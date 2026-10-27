# Contracts runtime: execution appointment authority

## Goal

Connect Identity's existing contract-scoped access policy to a Contracts-owned,
current execution appointment source. Consultant access must require both an
active contract-scoped grant and an effective appointment for the same company,
project, and contract.
Expose the proposed bounded `GET /api/v1/contracts/{contractId}` lifecycle read
using the same current scoped authorization.

## Rules

- MySQL is authoritative; execution appointment start is inclusive and end is
  exclusive.
- Only an Active contract can satisfy an Execution appointment check.
- Identity continues to own grant and permission evaluation. Contracts owns the
  contract and execution appointment records and implements Identity's published
  `ExecutionAppointmentLookup` interface.
- The contract's project must match both the grant scope and appointment.
- No contract activation, signature method, LOA acceptance, award, commercial
  term, or appointment mutation behavior is introduced by this slice.

## Owned scope

- Contracts tables, Eloquent model, appointment lookup implementation and
  provider binding.
- Contract read repository, service, thin controller and authenticated route.
- Focused MySQL-backed API and authorization tests.

## State

Local implementation is in progress. This slice does not complete the Contracts
workflow or any BA-M story. Owner review remains pending at the overall review.
