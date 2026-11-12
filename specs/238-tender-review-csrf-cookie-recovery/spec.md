# Tender technical review CSRF cookie recovery

## Goal

Keep the Owner technical assessment and committee clarification actions on their localized recovery path when the browser contains an absent or malformed encoded CSRF cookie.

## Source and scope

- UI: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx`.
- The shared local cookie reader is used before assessment and clarification commands. It reads only the existing `ba_csrf` cookie.
- This change affects client-side parsing only. API authorization, the technical scoring rubric, clarification rules, sealed financial data, and command payloads remain unchanged.

## Acceptance criteria

1. A missing CSRF cookie returns `null` and uses the existing localized session-recovery message.
2. Invalid percent encoding returns `null`; it does not throw before the action's normal error state can render.
3. Valid cookie values are decoded and sent only through the existing `X-CSRF-Token` header.
4. The behavior applies to technical assessments and committee clarification requests that use this helper.
5. Add source regression coverage; keep this slice open until the Web checks and authenticated Owner/Consultant EN/AR walkthrough pass.

## Synthetic inputs

No database records are needed. Cover missing, valid percent-encoded, and malformed values (for example `%E0%A4%A`). Never log or persist token contents.

## Deferred verification

Regression source is added but not executed during the coding batch. Run it with the Tender Web suite, lint, typecheck, build, and authenticated role walkthrough in the coordinated bulk pass.
