# Private file HEAD stream cleanup

## Brief

Complete PL-04's exact-file delivery lifecycle by ensuring every active private
file stream handles an authorized `HEAD` request without leaking its already
opened stream, sending bytes, or recording completion.

## Acceptance

- Preserve the existing authentication, current authorization, exact resource
  membership, private headers, and started-access audit.
- Close the verified stream immediately when the request method is `HEAD`, even
  if the framework does not invoke the streamed-response callback.
- If the callback does run, its `HEAD` guard must return without reading bytes
  or recording a completion audit; closing an already-closed resource is safe.
- A normal `GET` still streams the exact opened bytes and records completion
  only through the existing full-byte, non-aborted completion path.
- Cover every private-file stream controller in Controlled Evidence, Projects,
  Design, Tender, Contracts, Site, Payments, and Penalties.

## Implemented

The explicit close-before-response and callback guard now match the existing
Site stream behavior across the other active exact-file controllers, including
both inline `response()->stream()` previews and streamed downloads. No route,
permission, content, response-header, or audit contract changed. A PHPUnit
source regression enumerates all 30 private-file stream controllers and checks
both guards occur before response creation/byte delivery.

## Verification

The regression source has not been run. Include the HEAD empty-body/no-complete
audit and subsequent exact-byte GET completion paths, authorized and denied
scope cases, and all-module stream coverage in the coordinated PL-04 API/MySQL
bulk pass. PL-04 remains open.
