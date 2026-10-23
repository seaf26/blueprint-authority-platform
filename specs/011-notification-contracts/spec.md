# PL-01 scoped notification contracts — lean specification

## Brief and boundary

Task PL-01 / BA-C05 AC1–7 with relevant BA-E08 AC1/3. This local contract slice
adds a closed `system-event-envelope/v1` beside unchanged human `event-envelope/v2`,
and deterministic Communications source bindings. It is not a worker, provider,
API, UI, chat, routing-matrix, deadline calculator, appointment lifecycle or JWT
implementation.

The source of Site deadline, breach and Consultant responsibility facts remains
`contracts/fixtures/site.fixture.json`. The Communications validator invokes the
Site validator and reads those records; it does not make a disconnected clock or
breach copy.

## Contract decisions encoded for review

- System events carry a stable event ID, exact event/schema version, producer and
  evaluation identity, source/business version, project/contract scope, occurrence
  and recording time, and causation without invented human actor, company role or
  grant attribution.
- The consumer fixture explicitly admits accepted human v2 and system v1 envelopes.
  Unknown/malformed versions are validation failures, visible for recovery rather
  than successful acknowledgements.
- A logical notice identity is `eventId + purpose + recipientId`; in-app notice,
  channel and attempt identifiers/outcomes remain separate. Reporting and
  Communications checkpoint each event independently.
- The fixture treats persisted in-app, provider accepted, evidenced delivery, read,
  failure and uncertain acceptance as different facts. No result claims exactly-once
  external delivery or a repeated formal action.
- Recipient eligibility is derived from current Site assignment, current complete
  grant, effective Execution appointment and source scope. The same recheck controls
  send/open/list/count/digest/attachment. No ordinary-read duty denial is invented.
- A supplied synthetic Owner routing record is clearly labelled unresolved; it is
  not a production Owner role/channel default and produces no recipient.

## Coverage map

| Requirement | Evidence | Status |
| --- | --- | --- |
| BA-C05 AC1–3 | stable source event/notice identities, independent checkpoints and channel outcomes | Modeled in synthetic contract |
| BA-C05 AC4–6 | current recipient/access rechecks, no metadata/count/digest/attachment disclosure | Modeled in synthetic contract |
| BA-C05 AC7 | source event is not a business action; completed/reassigned source mutations suppress stale recipients | Partial: no runtime transaction/worker |
| BA-E08 AC1/3 | actual Site on-time/overdue/breach IR facts and Consultant attribution | Modeled in fixture binding |

## Explicit gaps

Production routing matrix/channels/templates, reminder timing, provider semantics,
retry/backoff/leases, retention, replay authority, provider callbacks and runtime
atomicity/concurrency are unresolved. This does not choose an Owner role/channel,
provider, appointment/departure lifecycle, signature, commercial or financial rule.
