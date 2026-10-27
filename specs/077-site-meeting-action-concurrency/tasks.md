# Tasks

## SITE-MEETING-ACTION-CONCURRENCY-01 — active

- [x] Confirm current lock and transactional completion path before adding coverage.
- [x] Add an independent-process MySQL race test using two distinct command IDs and the same action/evidence.
- [x] Assert one completion, one command receipt, one audit and one outbox event; assert the competing worker returns the normal already-completed result.
- [x] Run focused MySQL test, Pint, PHPStan and whitespace checks; record exact result.
- [ ] Keep task and BA-E13/E-05 acceptance open for end review.
