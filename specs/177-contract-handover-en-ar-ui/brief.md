# M-05 contract handover EN/AR UI

- **Task:** localize the existing contract site-handover workflow completely in English and Arabic, including page metadata, statuses, signers, attachment states, create/revise/sign actions, validation, and result feedback.
- **Source:** `specs/007-contracts-phase-contracts/verification.md` M-05 handover criteria; `apps/web/AGENTS.md` localization rules; existing accepted API behavior and current project-locale resolver.
- **Starting revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`. The shared working tree is heavily modified, including the handover page, panel, and locale dictionary. Preserve all existing changes and `tmp/`.
- **Owned files:** `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/site-handover-panel.tsx`, its existing server page only for passing the localized dictionary, `apps/web/src/lib/i18n/dashboard-locale.ts`, a focused source regression, and this spec folder.
- **Required behavior:** no hard-coded user-facing copy in the handover panel or page metadata; locale-aware inspection/effective dates, audit timestamps, and signer counts; preserve user-entered handover content and keep filenames, media types, UUIDs, and other technical identifiers naturally directed; page stays RTL in Arabic; API requests, exact handover versions, permissions, and signature meaning do not change.
- **Verification:** add English/Arabic coverage for the panel's visible text and branches. Do not run checks during the code batch; include them in the coordinated final verification.
- **Dependencies/gates:** no unresolved policy dependency. This is presentation-only and does not create signatures, activate a contract, or bypass the accepted LOA/handover gates.
