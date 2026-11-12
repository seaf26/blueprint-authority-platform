# Plan

1. Reuse the existing synthetic Owner, project, procurement account, scoped grant, BOQ upload, and fake local evidence fixture.
2. Upload one exact BOQ FileVersion while the grant is active.
3. Revoke and clear that grant, then request the exact content route.
4. Assert the concealed denial, absence of file delivery headers/body, and absence of started/completed audit rows.
5. Defer all test execution to bulk verification after the coding batch is complete.
