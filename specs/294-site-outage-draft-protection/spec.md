# Site system outage draft protection

## Goal

Prevent loss of a Site system-outage report or its uploaded-but-unverified evidence while the Owner records an outage interval.

## Scope

- Protect the existing two-step evidence upload and outage verification flow in `SiteSystemOutageForm`.
- Preserve the current project-timezone conversion, CSRF handling, upload/verification command IDs, retry behavior, and server authorization.
- Keep outage windows and SLA treatment governed by the existing API; this UI change adds no outage or penalty rule.

## Acceptance

1. Editing the interval or selecting evidence marks the form as unsaved and displays localized English/Arabic status.
2. A verified outage clears the form's guard; failed, denied, invalid, or uncertain results retain its attempt and draft. While an upload attempt has no confirmed FileVersion ID, interval and file inputs stay locked so retry uses the same upload command ID and file; retry remains available.
3. Navigation away with a dirty form asks before discarding it. Restarting a partial attempt also asks before clearing the attempt.
4. Confirmed restart clears the draft and resets the native file input so the next attempt visibly starts empty.
5. The guard is registered separately from other dashboard forms.

## Verification status

Deferred assertions cover guard registration, status, confirmation, and file-input reset. Web tests, lint, typecheck, build, API lifecycle checks, and authenticated Owner EN/AR walkthrough remain part of the bulk pass. E-01/W-05 remain open.

## Boundaries

No API contract, outage authority, SLA calculation, penalty, payment, notification, or evidence format changes.
