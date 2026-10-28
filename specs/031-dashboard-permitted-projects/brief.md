# Dashboard permitted projects — task brief

## Goal

Replace synthetic home-screen metrics with the first authenticated, server-rendered business view: the projects currently visible to the signed-in account. Keep the existing Next.js admin template as the layout and component source.

## Source authority

- Approved Identity & Access and Projects designs recorded in Notion.
- `contracts/openapi/v1.yaml` and `contracts/openapi/phases/identity-projects.yaml`.
- `specs/029-permitted-project-list-runtime/verification.md`.
- The accepted Next.js server-side session design: opaque Secure HttpOnly cookie; tokens stay on the server.

## Acceptance checks

- Read the opaque session cookie only in the Next.js server component; never send access or refresh tokens to browser code.
- Read the stored credentials through the internal BFF API, refresh and rotate close-to-expiry access tokens, handle a concurrent refresh safely, and retry a rejected bearer once.
- Request only the permission-filtered `GET /api/v1/projects` endpoint with `cache: no-store`; do not accept project IDs or grants from the browser as authority.
- Validate the response and expose only project ID, label, and record version to the rendered component.
- Render clear empty, unsupported-account, and unavailable states. Show the API's next page using its opaque signed cursor.
- Remove synthetic metrics from the home page so it does not present sample values as real project facts.
- Cover missing sessions, allowlisted output, refresh, a rejected token, a concurrent rotation, invalid responses, and unavailable sources with tests.

## Safety boundaries

- This is a project-list screen, not a project detail route or a complete phase workflow.
- No access token or company metadata is returned to client code.
- No fabricated project state, counts, or business metrics.
- No provider setup, payment, merge, push, or deployment.
