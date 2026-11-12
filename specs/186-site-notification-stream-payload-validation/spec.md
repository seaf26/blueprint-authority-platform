# Site notification stream payload validation

## Goal

Validate every persisted Site notification snapshot before it reaches the dashboard UI, regardless of whether it arrives through the JSON inbox or bounded SSE stream.

## Inputs and authority

- Payload source: authenticated, contract-scoped Site notification API and its same-origin BFF stream.
- Field vocabulary: the Site notifications OpenAPI contract and existing `loadSiteNotifications` allowlists.
- Target paths: only the existing Site command center and inspection-detail route shapes.
- English/Arabic system notice titles remain presentation-only; authored titles remain text and are rendered with bidi isolation.

## Acceptance criteria

1. A shared pure parser validates IDs, categories, title length/non-emptiness, known nullable system-notice codes, allowed internal target paths, timestamps, muted categories, inbox count, and the 50-item response bound.
2. The JSON inbox BFF and browser inbox snapshot use the same parser.
3. The SSE handler validates each event with the same parser before updating the visible inbox. Invalid events are discarded and do not replace a valid snapshot.
4. Projection returns only supported fields; unknown properties are dropped.
5. Regression sources cover a valid synthetic snapshot and malformed target, unknown notice code, duplicate muted categories, unsafe count, and both client delivery paths.
6. Run relevant API/web and browser checks in the coordinated bulk verification; do not run checks during the coding batch.

## Boundaries

- No recipient scope, permission, notification persistence, API shape, or workflow producer changes.
- Invalid streamed payloads do not trigger actions or links. Access remains current-account/current-contract scoped on the API.
- No email or external notification provider is introduced.
