# Contract programme decision notifications

## Scope

Deliver an in-app project notification to the Contractor account that submitted a programme revision when the appointed Consultant records an approval or rejection. This is an internal dashboard notice only; it does not send email or alter Contract, payment, penalty, or Site state.

## Requirements

- Record the notification in the same database transaction as the immutable programme review decision and outbox event.
- Pin the notice to the exact programme revision, business version, and decision event.
- Notify only the account that created that revision. Do not broadcast the decision to other accounts at the Contractor company.
- Re-resolve the source when listing, opening, or marking a notice read. Require the recipient account to remain active, belong to the awarded Contractor company, match the revision author, and retain current scoped `contract.programme.read` authority.
- Return a fixed, validated path to the exact Contract programme revision anchor. Do not accept arbitrary target paths or anchor identifiers from source data.
- Expose distinct English and Arabic labels for approved and returned revisions.
- Provide individual and mark-all read controls; report success only after the scoped API confirms the command.
- Keep the programme review transaction successful without creating a notice when the submitter account is no longer active or no longer authorized; its source must not appear in the recipient's notice list.
- Do not send external email or alter programme, Contract, payment, penalty, or Site decisions.

## Regression coverage

`apps/api/tests/Feature/Contracts/ContractProgrammeSourceDeliveryTest.php` covers creation of an exact-version approval notice, exact rejected-decision resolution, wrong-recipient denial, revoked-grant suppression, and inactive-account suppression. `apps/web/scripts/dashboard-data.test.mjs` covers the approved/returned codes, same-project route shape, and rejection of an injected query target. Execute these sources and add the authenticated EN/AR browser check in the coordinated bulk pass.

## Verification status

Implementation and regression sources added. Tests and browser verification are deferred to the agreed bulk pass. The task remains open until those checks and independent review pass.
