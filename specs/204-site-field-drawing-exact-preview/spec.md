# Site preview of the exact approved field drawing

## Goal

Allow an Owner, awarded Contractor, or currently appointed Consultant who can read the Active Contract to preview the exact Contractor drawing currently approved for field use from the Contract handover workspace.

## Source of truth and scope

- The current Shop drawing and approved Design source are resolved by `ApprovedContractFieldDocumentReader` for the current Contract business version.
- The streamed FileVersion is the Contractor's exact immutable `shop-drawing` original, scoped to the same Project, awarded company, Contract, Shop drawing ID, and Shop business version. It is the approved Shop file shown on site; the source Design revision is retained separately by the register.
- Current `contract.read` scope is checked on every request. The Contract must be Active and Site Available. Unlisted, superseded, rejected, guessed, or stale Shop IDs are concealed.
- Access is limited to the Project Owner, the Contract's awarded Contractor, or a company currently typed as a Consultant with an effective execution appointment for this exact Project and Contract. Other appointed companies, expired appointments, and companies with only a matching read grant are concealed.
- The byte stream uses the existing private object store, checksum verification, exact Content-Length, no-store/nosniff headers, and Site delivery audit records.

## Acceptance

1. The in-page preview works through a same-origin session-bound BFF for the exact current field-approved Shop drawing.
2. Revoked `contract.read`, other appointed non-Consultant companies, expired appointments, foreign contracts/projects, foreign companies, stale Shop versions, unapproved/replaced Design sources, and guessed Shop IDs cannot stream bytes or create delivery audit records.
3. The response reveals no object-storage locator and carries private no-store/no-sniff headers plus the exact byte count.
4. Site-localized preview labels and unsupported/error/download fallback behavior remain in use.

## Verification

API lifecycle/authorization, contract-route parity, BFF stream headers, and the authenticated Owner/Contractor/Consultant English/Arabic handover walkthrough are deferred to the coordinated bulk verification. No task is Done from source implementation alone.
