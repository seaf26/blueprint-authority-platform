# Site RFIs

## Source and status

- **Parent work item:** E-05, BA-E11 — Formal Site RFI.
- **Authority:** owner-supplied BA-E11 brief (2026-10-27); existing Site, Contracts, Identity, Design, and Controlled Evidence boundaries.
- **Status:** local implementation brief. BA-E11 and E-05 remain open pending full verification and owner acceptance.
- **Current code baseline:** `feature/dashboard-login-action-gates` at `eacc924a9a18b895b1e87480dfb3854ac8e0a690`; preserve the pre-existing dirty worktree.

## Goal

Persist a formal, immutable Site RFI question from an authorized Contractor Site Engineer, route it through an authorized Execution Consultant Document Controller, and retain an appointed Design Consultant's formal answer against the exact original question and Design drawing revision.

## Required behavior

1. The Contractor Site Engineer submits the exact active Contract, subject, detailed question, drawing references, attachment FileVersion IDs, and target identity. The service derives submitter and submission time on the server.
2. An Execution Consultant Document Controller assigns the RFI to an appointed `execution-site-engineer` or `execution-resident-engineer`. Assignment is scoped to the same active Contract and current execution appointment.
3. A design question is routed to an appointed Design Consultant. The supported exact formal-response role is `consultant-discipline-engineer`, which must have both a current scoped grant and a matching active Design appointment.
4. The issued answer records responder, server issue time, attachments, and an exact current approved Design drawing revision, permanently linked to the original question.
5. Site never writes Design, Contracts, Identity, or Controlled Evidence tables. Attachments are exact immutable Controlled Evidence FileVersion pins. Every transition atomically writes Site state, audit, idempotency receipt, and outbox event in MySQL.

## Physical-work impact boundary

BA-E11 requires a newly created linked IR when an answer changes completed physical work, and the answer cannot itself accept inspection or payment. The Contractor explicitly selects the exact issued answer while submitting a new IR. The API checks that the answer belongs to an RFI submitted by the current Contractor account in the current Contract version and that the account has `site.rfi.read`; it then stores the link as immutable IR source data. The answer does not create an IR, accept work, add quantity, create an IPC, or authorize payment. The ordinary current work-item, handover, drawing, evidence and `site.ir.submit` checks still apply.

## Verified authority adapters

- Contractor submitter: `contractor-site-engineer`, contract-scoped `site.rfi.submit`, `AppointmentRequirement::None`.
- Document Controller: `consultant-document-controller`, contract-scoped `site.rfi.assign`, `AppointmentRequirement::Execution`.
- Execution assignee: `execution-site-engineer` or `execution-resident-engineer`, same-contract effective execution appointment.
- Formal Design responder: `consultant-discipline-engineer`, project-scoped `site.rfi.respond`, `AppointmentRequirement::Design`. `DesignAppointmentLookup` proves company/project/role authorization without Site accessing Design persistence.
- Contracts exposes the active contract and effective execution-appointment ID through `SiteContractSourceReader`; Design exposes only current approved revision lookup through `ApprovedDesignRevisionReader`.

## Out of scope

No automatic notifications or delivery, inspection acceptance, payment/certification, quantity, variation, legal signature, grant issuance, appointment mutation, or broad RFI workflow is introduced. The product brief does not define field lengths, enumerations, attachment count/size, multiple assignees, or non-design answer authorities; use existing technical constraints only and fail closed for unsupported paths.
