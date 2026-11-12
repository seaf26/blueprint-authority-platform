# Payment evidence HEAD through the authenticated BFF

## Context

The Payments API already supports an authorized `HEAD` request for exact IPC evidence. Its controller closes the verified stream and returns safe file metadata without sending file bytes or recording a completed delivery. The same-origin Next.js content route previously exposed only `GET`, so clients could not use that existing bodyless behavior through the authenticated browser boundary.

## Acceptance

- `HEAD` uses the current authenticated session and the same exact contract, IPC version, evidence kind, and FileVersion scope as `GET`.
- Invalid identifiers and unsupported evidence kinds remain inaccessible; authorization failures retain generic status handling.
- Successful responses expose only an allowlisted PDF/JPEG/PNG media type, inline disposition, and validated content length with private/no-store, no-cache, and nosniff headers.
- No response body is forwarded or created; no file bytes are read by the BFF.
- The upstream request is explicitly `HEAD`; it must not invoke the byte-stream `GET` path.
- `GET` preview and download behavior remains unchanged.

## Verification

The deferred Web regression source verifies the upstream method and a null response body, and checks that the BFF route implements the bodyless metadata response. Include authenticated and denied HEAD requests, no completion audit, and normal exact-byte GET completion in the coordinated PL-04 / F-03 API, Web, contract, and browser bulk pass. No tests or checks were run during implementation.
