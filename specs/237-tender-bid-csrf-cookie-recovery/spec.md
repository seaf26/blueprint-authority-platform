# Tender bid CSRF cookie recovery

## Goal

Keep the Contractor's bid draft and revision actions usable when the browser contains a malformed encoded CSRF cookie.

## Source and scope

- UI: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx`.
- The form reads the existing `ba_csrf` cookie before posting a sealed bid file, team CV, bid revision, or final submission.
- Cookie parsing is local browser input. A missing or malformed token must be treated as unavailable and shown through the existing localized session-recovery message.
- No API, authentication, cookie format, permission, bid, or financial-envelope contract changes.

## Acceptance criteria

1. A missing cookie returns `null` from the token reader and follows the existing recovery message path.
2. A percent-encoded cookie that fails `decodeURIComponent` is handled the same way; it does not throw outside the action's error UI.
3. A valid cookie is decoded and continues to be sent only in the existing `X-CSRF-Token` header.
4. The same behavior applies to all bid actions that share the helper.
5. Add regression source coverage. Keep this slice open until the coordinated Web checks and Contractor browser flow pass.

## Test data

No database data is needed. Use synthetic cookie strings: absent, valid percent-encoded, and malformed percent encoding such as `%E0%A4%A`. Do not log or persist token contents.

## Deferred verification

The source regression is added but not executed during the coding batch. Run it with Web lint, typecheck, build, and the authenticated English/Arabic Contractor flow in the coordinated bulk pass.
