# Tender Review and Award

**Status (2026-10-30):** The owner’s current PL-14 decision supersedes the earlier financial-scope content: financial-envelope opening, BOQ prices, price review, and financial scoring are closed for this slice. Public contracts must not disclose or accept BOQ rates or financial-score inputs, and Tender evaluation configuration must reject financial criteria. Actual committee recommendation, award, LOA, and Tender-to-Contracts handoff are deferred until a secure financial opening and price-review design is separately approved. The public inbound-email ingress remains removed; only a trusted internal adapter with future provider-signature verification may feed correlation, and unmatched or ambiguous replies require audit/outbox evidence. Earlier focused verification remains historical evidence only; full API and repository-wide validation are still not claimed. TEN-01 v1 and the PL-01 accepted-artifact pins remain unchanged.

**Additional owner scope update (2026-10-30):** Keep all future financial/recommendation/award representation opaque and non-operational: no monetary value fields in Tender schemas, fixtures, or Tender handoff records, and no active Tender routes or commands for opening, price review/comparison, recommendation, award, or LOA. An opaque reference to the encrypted financial envelope may remain only for sealed intake; no reveal, parsing, comparison, or scoring behavior is in scope. Amount fields owned by Contracts remain outside Tender. This supersedes any earlier detailed schema or acceptance text below that asks for BOQ rates, prices, evaluated amounts, award values, or active award/LOA flows.

**Owner implementation rule (2026-10-30):** Do not stop implementation for product details Seaf has not decided yet. Choose the smallest reversible behavior that follows the approved module boundaries and contract shapes, keep it configurable per tender where the contract supports it, record the assumption and its consequences, and continue. When Seaf decides the detail, extend or revise the implementation. This rule does not permit live provider effects, price opening, award/signature actions, or choices that cross security/legal gates; if one of those is a true prerequisite, continue independent work and leave only that dependent action inactive.
**Approved design copy:** [`design.md`](design.md).
**Approval record:** Seaf explicitly approved this design and scope on 2026-10-29. The Notion page `Tender — module review` contains the dated `TEN-01 successor addendum — 2026-10-29 — v1.1`, referencing TEN-01 v1. TEN-01 v1 remains unchanged. Runtime implementation is authorized under the standing full-project completion plan recorded in the project `AGENTS.md`; review of exact results and unresolved domain decisions remain separate gates.

## Goal

Extend Tender with technical-only configurable evaluation, clarifications, addenda and bidder-team evidence while preserving exact versions, auditability, scoped authorization and existing module boundaries. Financial opening, price review, recommendations, awards, LOAs, and Tender-to-Contracts handoff are deferred.

## Actors

- Procurement/authorized tender user configures tender evaluation, amendments, deadlines and bidder-specific clarification requests.
- Tender committee members review technical eligibility and technical assessments. Financial opening, price review, recommendations, and awards are not part of this slice.
- Consultant reviews contractor-proposed named team members and CVs and committee-referred alternatives.
- Contractors submit sealed bids, named team CVs, clarification responses and allowed bid revisions. Financial envelope opening and all price review remain deferred.
- Site receives awarded team references and owns post-award replacement/addition approval and the no-start gate.

## User stories and acceptance scenarios

### P1 — Review technical qualification assessments

As a tender committee member, I can review every eligible bid after the existing preliminary Pass/Fail gate and record technical assessments against the exact issued package version. Financial envelopes, BOQ rates, price review, recommendations, and award decisions are not available in this slice.

- Given a published tender with its pinned package and technical-criteria versions, when eligible bids are evaluated, then every technical assessment references the exact bid and package version.
- Given project-configured numeric technical criterion scales, weights and evidence rules, when assessors score a bidder, then the score references evidence and rationale and validates against the published configuration; financial criteria are rejected.
- Given a criterion score is recorded, then that score identifies its assessor, supporting evidence, exact bid version and exact tender/package version; contract and API acceptance coverage rejects a score missing any of those references or using mismatched versions.
- Given a user lacks current tender/project scope or required role, when they read or mutate evaluation records, then access is denied and no state/audit/outbox mutation occurs.

### P1 — Amend criteria and allow versioned bid revisions

As an authorized tender user, I can configure whether criteria may be amended after package issue and whether a deadline extension is made so affected bidders receive a fair, traceable opportunity to revise before closing.

- Given the tender's amendment option is disabled, when criteria amendment is attempted, then it is rejected without changing package, bid or deadline state.
- Given the option is enabled and an authorized user issues a criteria addendum, then the original and amended criteria/package versions remain immutable and affected bidders receive an auditable notification event.
- Given a bidder submits a permitted revision before the current authoritative deadline, then it becomes the current evaluation version while all previous submissions remain immutable; late or unacknowledged revisions are rejected.
- Given an authorized user chooses to extend the deadline, then the new cutoff is versioned and becomes the single authoritative deadline used by all bid commands and communicated to affected bidders.

### Deferred — price review, recommendation, award, LOA, and Contracts handoff

Financial-envelope opening, BOQ price review, recommendations, award/LOA creation, and Tender-to-Contracts handoff require a future reviewed security design. This slice creates none of those public contracts, commands, or runtime effects.

### P1 — Request bidder-specific clarification and associate replies safely

As an authorized tender user, I can select one bidder, prepare and review a tailored request and explicitly confirm sending. The contractor may reply by email or portal; email replies are associated automatically only when sender and unique request correlation validate.

- Given the user has not selected a bidder or confirmed recipient/content, then no email dispatch event is created.
- Given the user explicitly confirms sending a valid request after reviewing recipient and content, then dispatch is attempted through an injected fake email transport in acceptance tests; the test proves one dispatch to the confirmed recipient with the confirmed content and request correlation, without configuring or contacting a live provider. No dispatch occurs before confirmation.
- Given a portal reply or unambiguously correlated email reply arrives from the bidder's authorized contact, then it is linked to the exact request, contractor and tender.
- Given email correlation/sender is absent, mismatched or ambiguous, then the reply is quarantined for authorized resolution and never guessed into another bidder's record.
- Given a response changes common scope, specification or evaluation criteria, then it cannot silently change the tender and follows the formal addendum/resubmission process for affected bidders.

### P1 — Capture and approve named contractor team members

As a Consultant, I can review named proposed team members and CVs included in a bid, then approve or reject a specific proposed person.

- Given a bid includes its proposed team, then each person/CV is tied to that bid and exact version.
- Given an awarded team is handed to Site, when a contractor proposes a replacement or additional person, then Site records the named individual and CV and requires Consultant approval before work may start.
- Given Site has no current approval for the proposed person, when the Site commencement command is called, then commencement is denied with a recorded reason.
- Given Site has current Consultant approval for the exact person and version, when the Site commencement command is called by an authorized actor, then the commencement record references that approval and team version.

### Deferred — Configure committee and award authority

Committee membership may support technical review. Award authority, recommendation approval, and any contract activation are deferred with the price-review and award-handoff scope.

## Constraints

- Existing preliminary Pass/Fail eligibility stays before bid submission; only technical evaluation is in scope. Financial envelopes remain sealed and public BOQ price/financial-score inputs are prohibited.
- No universal price-plus-qualification formula, thresholds, committee quorum or legal rule is invented.
- MySQL remains authoritative; use existing Tender, Controlled Evidence, outbox, authorization, and Site boundaries.
- All changes are tested using synthetic data. No real email, award, signature, payment/provider action, staging or deployment.
- Browser UI remains deferred pending auth/session decisions.
- Preserve all source versions, bid revisions, addenda, deadlines and approvals; no mutation overwrites signed/issued/submitted history.

## Entities and version relationships

Tender technical-evaluation configuration/version; technical criterion/scale/weight; published criteria version; bid revision/current-version pointer; clarification request/reply/correlation/quarantine with audit/outbox evidence references; named team member/CV reference; Site team-change request/approval; audit/outbox records. Financial envelopes remain sealed and are not public review inputs.

## Assumptions and open items

- Only technical scoring scales and values are tender-configured and published; numeric scale maximum and weights are validated per criterion. Financial criteria and scoring are rejected.
- Latest valid accepted bid revision before the current authoritative close is the current version; previous versions remain retained. Withdrawal behavior is not part of this slice.
- Clarification deadlines are optional per request; attachments use scoped controlled-evidence references; email matching failures are quarantined.
- Existing notification outbox carries recipient/audience events; this feature introduces no provider selection. A trusted internal email adapter must provide future provider-signature verification before passing sender identity to correlation.
- Any already-existing Site context required for the no-start gate must be confirmed during planning; if no Site runtime exists, implement the Site-owned API/data boundary and synthetic no-start contract without activating a real site.
- Recommendation, award, LOA, and Tender → Contracts handoff are deferred until secure financial opening and price review are separately approved; existing opening/secrecy controls remain in force.
- Runtime implementation may begin only after Seaf approves the exact implementation plan. The approved resolutions are recorded on the Notion page `Tender — module review` in the dated TEN-01 v1.1 successor addendum; TEN-01 v1 remains unchanged. The addendum records only resolutions explicitly approved in this task, including the requirements above; it does not add inferred decisions.
