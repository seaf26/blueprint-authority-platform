# Tender setup EN/AR UI

- **Task:** localize the Platform Tender setup workspace, including metadata, catalog editing, qualification criteria version history, validation, and denied/unavailable/error feedback.
- **Source:** active dashboard English/Arabic localization requirement; existing Tender setup route contracts and authorization; `apps/web/AGENTS.md`.
- **Starting revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`. The worktree contains substantial existing changes; preserve them and `tmp/`.
- **Owned files:** Tender setup page and workspace, the shared dashboard locale dictionary, one focused source regression script, the `test:foundation` registration, and this spec folder.
- **Required behavior:** all user-facing copy is localized in English and Arabic; set page `lang` and RTL direction for Arabic; format criteria version numbers for locale; preserve technical IDs and JSON verbatim; do not change role checks, API routes, payloads, idempotency, or criteria activation semantics.
- **Verification:** add EN/AR source coverage now; defer all tests, lint, typecheck, build, and browser checks to the coordinated final batch.
- **Gates:** this change does not grant Platform Tender setup access. The protected permission administration flow remains unavailable and the page must keep its existing denied state.
