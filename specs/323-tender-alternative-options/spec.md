# Tender alternative options

## Intent

Let a registered Contractor submit a technical alternative as a distinct option
alongside the immutable base bid. The Consultant can refer a specific option to
the configured Tender committee. Committee members record reasoned compliance
assessments; an explicitly configured Tender decision authority records whether
the option is admissible for a later recommendation.

The owner previously approved this workflow and said alternative options must
remain separate from the base bid. This feature does not open or expose prices,
change BOQ quantities, rank bidders, make a recommendation, award work, issue an
LOA, or hand a Tender to Contracts.

## Approaches considered

1. Store alternatives as fields on the sealed bid. Rejected because it mixes an
   optional option with the immutable base offer and makes revisions ambiguous.
2. Store each option and each committee action as append-only Tender records.
   Chosen because it preserves the base bid and lets every option pin its own
   package, bid, file, committee, and decision versions.
3. Add option prices and let the committee compare them. Deferred because
   financial opening and price-review rules are not approved; all price data
   remains sealed and outside this feature.

## Functional scope

- Tender setup includes an explicit `alternatives_allowed` choice, defaulting
  to unset/disabled for existing and new packages until the Owner enables it.
- A qualified registered Contractor may create an alternative draft under its
  submitted base bid before the current bid deadline, attach one or more exact
  private technical FileVersions, and submit it as a separately identified
  option. The record is bound to the exact published package version, current
  base-bid revision, Contractor company, evidence FileVersions, and command
  receipts. It has no price fields.
- The base bid and its BOQ/package pins are never edited by alternative actions.
- The current appointed Design Project Director may refer one exact alternative
  to the current configured evaluation committee. The referral pins the exact
  committee configuration version. No email is sent.
- The Owner's existing Tender evaluation configuration carries an optional
  minimum assessment count and one final decision authority selected from the
  current committee. Both remain unset by default and are versioned with the
  committee configuration.
- Current committee members can append a reasoned `compliant` or
  `non_compliant` assessment against the published technical requirements.
- The Owner configures an explicit minimum number of assessments and a single
  final decision authority from the current committee roster. These values are
  unset by default; an option cannot become admissible until both are configured
  and enough committee assessments exist. This avoids inventing a voting rule.
- The configured authority records an append-only `admissible` or `not_admissible`
  decision with a reason. An admissible option is represented only as eligible
  for future recommendation; recommendation, financial evaluation, award, LOA,
  and Contracts handoff remain unavailable.
- All views are project/Tender/Company scoped, recheck current identity and
  permission, conceal guessed or cross-company IDs, preserve denial and stale
  version responses, and keep financial-envelope identifiers and contents out
  of alternative read models.
- The Project Director's read model includes submitted alternatives awaiting
  referral and already referred alternatives, but omits Contractor drafts.
  Committee members see only alternatives referred to their current committee
  configuration. The read model supplies current, server-derived `can_refer`,
  `can_assess`, and `can_decide` action flags; the UI uses these flags to hide
  actions the current account cannot perform. Final-decision authority must
  still be a member of the exact current committee configuration.
- Exact evidence delivery follows the same visibility boundary: the Project
  Director cannot fetch an alternative's private evidence until the Contractor
  has submitted it, and committee members cannot fetch evidence for an
  alternative referred under a different or superseded committee configuration.
- English and Arabic Contractor, Consultant, and committee screens show the
  option, exact versions, status, evidence preview, reasoned assessment history,
  and clear loading/empty/denied/unavailable states.

## Technical boundaries

- API owns authority, transactional state, immutable history, and audit/outbox.
- Web uses the existing authenticated BFF and exact private FileVersion preview.
- Contracts, OpenAPI, schema/fixtures, and route inventory change together.
- Synthetic data only. SMTP, official financial opening, amount entry, price
  comparison, ranking, recommendation/award, signatures, deployment, and live
  effects remain disabled.
- API surface: `POST/GET /api/v1/tenders/{tenderId}/bids/{bidId}/alternatives`,
  `POST /api/v1/tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/evidence`,
  `POST .../{alternativeId}/commands:submit`,
  `POST .../{alternativeId}/commands:request-committee-review`,
  `POST .../{alternativeId}/committee-assessments`,
  `POST .../{alternativeId}/commands:decide`, and
  `GET .../{alternativeId}/evidence/{fileVersionId}/content`.
- Preserve existing worktree content and `tmp/`.

## Acceptance

1. An unset/disabled Tender denies alternative submission without changing bid,
   audit, or outbox state.
2. A qualified Contractor can submit an option before the current extended
   deadline; retries return the same receipt and changed retries conflict.
3. The option pins exact base bid, package, technical FileVersion and company;
   a revised/stale bid, revoked grant, or superseded package cannot be used.
4. Base-bid records and financial-envelope contents are unchanged and absent
   from alternative APIs/UI.
5. The current Consultant can request committee review of the exact option and
   committee configuration; unauthorized/stale requests are concealed or
   rejected without side effects.
6. Only current committee members can append assessments; each assessment is
   versioned, reasoned, and idempotent.
7. No final admissibility decision is possible until the Owner-configured
   authority, minimum assessment count, and current committee version are
   satisfied. Final decisions are immutable and reasoned.
8. An admissible alternative is visible as a distinct future-recommendation
   candidate, while official recommendation and all financial/award routes stay
   unavailable.
9. Private evidence preview streams only the exact option FileVersion and
   records successful full-byte delivery; no storage locator leaks.
10. English/Arabic browser paths cover Contractor submission, Consultant
    referral, committee review, accepted/rejected status, and denied/empty states.
11. A Project Director can discover and refer a submitted alternative; cannot
    see or assess Contractor drafts; a committee member cannot assess twice;
    only the configured current committee decision authority sees the final
    decision action after the configured assessment threshold is reached.
12. A Project Director's guessed draft-evidence URL returns inaccessible before
    storage access or download audit creation; current committee evidence reads
    remain pinned to the current referral configuration.

## Implementation sequence

1. Add package policy and append-only option/referral/assessment/decision schema.
2. Implement scoped API services, current authorization, receipts, history,
   audit/outbox, and exact FileVersion delivery.
3. Add route inventory, OpenAPI, JSON schema, and synthetic fixtures.
4. Add typed BFF adapters and bilingual Contractor, Consultant, and committee UI.
5. Add regression sources while coding. Defer executable suites and browser
   walkthrough to the coordinated post-coding bulk pass.
6. Independently review the completed slice, record verified evidence, and
   push the coherent checkpoint to `dev`. Keep Tender acceptance open until the
   full bulk pass and owner review.

## Implementation checkpoint — unsaved draft protection

The Contractor alternative-create fields and each committee assessment/final-
decision draft use the shared dashboard navigation guard with separate dirty
keys. EN/AR in-component status and leave-confirmation copy identify these
drafts. Only the corresponding confirmed mutation clears its key, and all
editable controls are locked during a command so an older response cannot
clear a newer edit. On confirmed assessment success, that alternative's
assessment reason is cleared and its selector returns to `compliant`; on
confirmed final-decision success, its final reason is cleared and its selector
returns to `admissible`. A mutation is confirmed only when HTTP succeeds and
the parsed response has the exact `status: "recorded"`; malformed or
unexpected 2xx responses preserve command identity, draft values, and dirty
markers and do not show success or refresh the success path. Failed,
conflicting, or ambiguous mutations preserve the draft values and dirty
markers. API payloads, permissions, deadlines, and decision rules are
unchanged. A focused source-level regression was added to the existing Tender
alternative-options test file; executable checks remain deferred to the bulk
verification pass.

## Deferred API regression checkpoint — 2026-11-16

Added focused cases to `TenderAlternativeOptionsTest` for changed create-payload
reuse of a command key; stale package and base-bid create attempts; revoked
Contractor-grant create, evidence-upload, and submit attempts; idempotent
committee-assessment replay and changed-payload conflict; a current committee
member who is not the configured decision authority; stale referral rejection
without event, audit, or outbox writes; and exact evidence delivery whose
completion audit is recorded only after the full byte stream is returned.
These are source regressions only. No API runtime behavior changed. Executable
tests, API/MySQL checks, and the coordinated Tender verification pass remain
deferred; keep T-06 open.
