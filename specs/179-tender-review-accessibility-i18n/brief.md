# Tender review accessibility localization

- **Task:** replace the remaining hard-coded English accessible name for the technical prequalification review summary with matching English and Arabic dashboard copy.
- **Starting revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`; preserve all existing dirty paths and `tmp/`.
- **Owned files:** the prequalification review workspace, EN/AR dashboard locale dictionary, a focused source regression, `test:foundation` registration, and this spec folder.
- **Required behavior:** accessible name follows the active dashboard locale; evaluation, financial-containment, permissions, and API behavior are unchanged.
- **Verification:** add source regression now; defer tests and all other bulk verification to the coordinated final pass.
