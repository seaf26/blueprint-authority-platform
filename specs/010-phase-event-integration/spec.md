# PL-01 phase event integration — contract brief

## Task

Integrate the independently verified Design, Tender, Contracts, Site, and Payments
contract candidates onto `72a7f2710337aacad6da0530deb4e76c82d3b1a8` without changing
their product decisions. This is a contracts-only local candidate; it does not
prove runtime enforcement, providers, payments, JWT, policies, outbox, or full
story completion.

## Exact candidate inputs

| Phase | Commit | Owned artifacts (integrated, not silently redesigned) |
| --- | --- | --- |
| Design | `5b9d1c61420ea7d58b8a9438f21d1d953740087a` | phase schemas, public DTO/OpenAPI parity, fixture/tests |
| Tender | `94abe82acc5d0123d0eb91dc101974ae58dd9e48` | phase schemas, public DTO/OpenAPI parity, fixture/tests |
| Contracts | `92c77c363114a49bcbf6c1b1ac242fbe78ae2ed1` | phase schemas, public DTO/OpenAPI parity, fixture/tests |
| Site | `c32b7b46e52abe5ebf2c90e8334427c199c95f6b` | phase schemas, public DTO/OpenAPI parity, fixture/tests |
| Payments | `99f026b0f436f342ea634e5ce7fd7d9ac75cd1b1` | phase schemas, public DTO/OpenAPI parity, fixture/tests |

Fresh phase verification later supplied Tender correction
`c9bcdf916d41af18b92e6861abdc7b3a0dfdab6b` and Contracts correction
`402684976da681b8500fedbae2eaefa180e15b3c`; both are merged as literal
ancestors. The integration adapter applies Design's verified Architectural
freeze output before constructing the connected Tender publication snapshot,
then validates that snapshot with the Tender phase validator. Standalone phase
fixtures still have independent IDs and cannot by themselves prove a joined
transaction.

## Integration ownership

This slice owns the common registry and aggregate validation wiring in
`contracts/scripts/validate-contracts{,.test}.mjs`, flat schema discovery,
cross-phase fixture/schema/validator, aggregate OpenAPI and README/Redocly
documentation, and this specification set. Phase-owned material remains the
verified candidate version except for a necessary, reported integration binding.

## Acceptance checks

1. Every existing and new validator/fixture suite runs through the master test
   and validation entrypoints; duplicate schema IDs and missing registered suites
   fail.
2. Aggregated public OpenAPI validates each phase's public DTOs while normalized
   internal v2 commands/events retain full opaque evidence pins. Public DTOs
   expose selectors/FileVersion IDs only and reject raw storage metadata.
3. One cross-phase fixture joins the genuine frozen sources through Tender,
   Contracts, Site, and Payments, including valid multi-company appointments and
   the stated protected decisions and negative reference/authority/payload cases.
4. Coverage/gap evidence distinguishes contract proof from runtime and product
   decisions, including the supplied Penalties rules-version mapping boundary.

## Explicit assumptions / proposed engineering mapping

`companyId` on canonical identity/grants is authoritative. Owner, consultant,
and contractor may be distinct companies. `ScopeRef.companyId` and event
`attribution.organisationId` do not establish authority. Foreign evidence keeps
its original scope and owning business version; downstream links validate the
permitted relationship separately.

The wire transport boundary is proposed engineering guidance for owner review:
internal normalized v2 retains `fileVersionId`, `fileId`, `objectVersionId`,
`checksumSha256`, scope, and `owningBusinessVersion`; public HTTP/browser DTOs
send application selectors and business inputs, and server-owned facts resolve
them. No raw object key, bucket, URL, or token is public. This is not an
approved new product endpoint or authorization model.

## Accepted historical integration and next bounded gap

Seaf accepted `36baf9bec1afb432561c8454ae37677a597979d4` on 2026-10-23 as the
overnight integration artifact (recorded cumulative evidence: 196 tests and six
OpenAPI documents). That acceptance is limited to this historical integration
scope; full PL-01 remains in progress. The stale “fresh verification” next step is
superseded by the separately scoped system-event/Communications contract slice in
`specs/011-notification-contracts/`.
