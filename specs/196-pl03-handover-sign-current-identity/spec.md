# PL-03 Contract handover sign current login identity

## Scope

`RecordContractSiteHandover::sign` must re-resolve the authenticated User's current CustomerAccount mapping inside the transaction before reading the Contract, handover, or party authorization. The actor ID and company must still match preflight.

This does not approve a signature method or legal effect. The command remains fail-closed with `SIGNATURE_POLICY_UNAVAILABLE` for an otherwise authorized, currently mapped signer.

## Acceptance

1. An unlinked or remapped signer is denied before Contract/handover reads and before signature-policy evaluation.
2. Denial creates no signature, command receipt, audit, outbox message, or Site activation effect.
3. An authorized signer with current identity still reaches the existing unavailable-policy response; no signature or activation is created.
4. Existing current role, scoped grant, party, and Contract checks remain authoritative.

## Regression and verification

`ContractSiteHandoverTest::test_handover_sign_denies_if_signer_identity_disappears_inside_the_transaction` simulates login mapping removal at the transaction-time recheck and asserts denial with no signature, command, audit, or outbox change. The regression is deferred to the coordinated API/MySQL pass. PL-03/M-05 remain open pending full handover, role, MySQL, and independent review.
