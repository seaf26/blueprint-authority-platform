# Site notification stream connection status

## Goal

Show whether the Site command center's authenticated Server-Sent Events (SSE) connection is starting, connected, reconnecting, or unavailable for the current account. This makes the existing live-update behavior observable to users without changing notification delivery or authorization.

## Data and source

- The source is the browser `EventSource` lifecycle for `/api/contracts/{contractId}/site-notifications/stream`.
- `open` means the browser connected; `error` means the browser is attempting its native reconnect behavior; the existing `access-revoked` event or a denied inbox read means the current account cannot receive the stream.
- The status contains no notification text, actor data, company data, credentials, or token. The SSE request continues to use the existing same-origin session and BFF authorization path.
- Copy is supplied by the existing English and Arabic dashboard locale dictionaries. RTL behavior remains controlled by the command-center locale.

## Acceptance

1. On initial load or Contract change, show a localized connecting status.
2. On `EventSource.open`, show a localized connected status; on `EventSource.error`, show a reconnecting status while allowing native reconnection.
3. On the existing access-revoked event or a concealed unauthorized inbox result, show an unavailable-for-this-account status and preserve the existing inaccessible inbox state.
4. Keep the existing stream cleanup on component unmount or Contract change; do not add a second polling timer or alter notification read/filter/preferences behavior.
5. Render the connection status as an accessible `role="status"` message in English and Arabic, with a visual indicator that does not rely on color alone.
6. Regression source covers event handlers, localized status copy, and the rendered status. Full browser, responsive, and bilingual walkthrough is deferred to bulk verification.

## Scope boundary

No API, SSE protocol, database, event consumer, notification recipient, retention, email, or provider behavior changes. The endpoint remains bounded and reauthorizes the current account on reconnect.

## Verification status

Implementation and regression source are present in the Site command center, dashboard locale dictionary, and `apps/web/scripts/site-command-center.test.mjs`. No test, typecheck, lint, build, or browser walkthrough has run; include them in the coordinated bulk pass. PL-16/W-05 remain open.
