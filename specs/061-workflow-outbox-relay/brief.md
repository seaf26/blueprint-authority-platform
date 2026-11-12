# Workflow outbox relay

## Goal

Relay committed workflow outbox records to internal event consumers with retryable, leased MySQL claims. This is shared delivery infrastructure for later Communications consumers.

## Confirmed boundaries

- `outbox_messages` remains the authoritative event source. Producers continue to insert the business result, audit record and outbox event in their existing transaction.
- A relay uses `FOR UPDATE SKIP LOCKED`, a per-row claim token and an expiring lease so another worker can recover a stopped claim.
- Dispatch is at least once. The stable source `event_id` is carried to consumers; consumers must deduplicate by this ID.
- Failures clear the claim, record a redacted error and set an infrastructure retry time. Exception text and provider responses are never stored.
- An event with no registered internal consumer is not acknowledged as published.

## Excluded until source decisions

No external notification channel/template, delivery provider, attachment delivery,
external send or reminder schedule is implemented. The internal-only
`outbox:relay --limit=100` command is scheduled once per minute with overlap
protection and single-server locking where the configured shared cache supports
it; it has not been run against pending development messages.

## State

Implementation is local and uncommitted. This provides the relay boundary only; it does not complete Communications or prove end-to-end notification delivery.
