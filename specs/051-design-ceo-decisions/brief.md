# Task 051 — Exact-revision CEO approval or rejection

## Goal

Implement the next Design step after technical sign-off: an authorised Owner CEO approves or rejects the same exact revision.

## Confirmed requirements

- A current project-scoped `owner-ceo` grant is required for the selected decision.
- The CEO acts on the exact revision and version that has technical sign-off.
- The CEO must be a different customer account from the technical signer, even if one person holds combined grants.
- Rejection requires a reason, preserves the earlier sign-off, records decision/audit history and requests Consultant revision.
- Approval does not freeze a discipline. Rejection notification request is durable only; no provider delivery is claimed.

## Boundaries

- Does not implement discipline freeze/unfreeze, all-five readiness, Tender publication, a decision-history dashboard, notification delivery, or legal signature.
- Does not alter review SLA behavior or the accepted exact evidence references.

## State

Implementation in progress in the existing local workcopy. No commit, push, merge, or deployment.
