# Tender contracts — PL-01 phase slice

## Brief

Define proposed engineering contracts for Tender from approved source criteria BA-D14 AC1–4, BA-T01–T17 AC1–4, BA-C03 AC5, BA-SUB04 AC2, DEC-03, DEC-13 and DEC-16. This is a contract/fixture slice only: it neither implements HTTP nor claims live access control, sealing, encryption, signature, or legal effect.

## Owned files

Only `contracts/schemas/tender-contracts.schema.json`, `contracts/schemas/tender-fixture.schema.json`, `contracts/fixtures/tender.fixture.json`, `contracts/openapi/phases/tender.yaml`, `contracts/scripts/validate-tender.mjs`, `contracts/scripts/validate-tender.test.mjs`, and this folder’s four records.

## Contract boundary

The tender module owns tender package/version, registration, qualification result, clarification/addendum, sealed receipt, opening/minutes, comparison/recommendation, and LOA acceptance facts. Project, design freezes, people, grants, company entitlement, files/evidence, appointments, and contracts are supplied authoritative references. Current authority is derived only from supplied current grants and source facts. A single grant must cover the whole requested scope; grants never combine to evade separation-of-duties.

Internal normalized commands and closed v2 events carry full immutable EvidenceRef pins. Public HTTP and browser DTOs carry FileVersion IDs and exact source selectors only; the server resolves those to the original scope, owner, object version and checksum. Tender publication binds every registered current revision included by each of the five frozen Design discipline packages. The synthetic source has six Design drawing FileVersions across five packages, with the consultant company scope and `design.drawing-revision` ownership preserved. Owner, bidder and Design Consultant companies are distinct in the synthetic case; event attribution organisation is a proposed mapping from the acting grant, not an authority source by itself.

## Required deterministic behaviour

- Publication requires a complete package plus exactly five distinct current frozen Design discipline-package refs, including section packages. The source drawing register, each package's complete included revision set, exact original evidence pins and the issued document selection must agree. An incomplete, duplicate, foreign, mismatched, or stale package/member fails closed. Published versions are pinned.
- Registration is idempotent by company/package; current eligible qualification is package/company specific; a failed applicant gets only the explicitly configured later attempt.
- Prequalification before bid opening is Pass/Fail only and is bound to the exact immutable package requirements version, submitted attempt, evidence pins, evaluator, and decision time. It has no score or central criteria ID/version. Weighted technical and financial scoring belongs after price opening; the separate post-opening technical assessment workflow remains intact. Financial opening and financial scoring stay closed while no approved opening method exists.
- Restricted documents, clarification visibility, addendum acknowledgement, sealed bid, opening, recommendation, award, and LOA acceptance honour exact package/company/version/deadline/scope facts.
- Pre-opening results, general DTOs, events, and counts do not expose price or private financial material. This contract does not prove storage encryption.
- Opening needs configured time and threshold plus authenticated appointed attendees. Every actual attendee signs one minutes version before a recommendation. Technical assessment may precede signatures, but recommendation cannot.
- Ties and a single compliant bid require supplied committee decision; comparison arithmetic remains supplied input. CEO self-approval is denied even when grants are combined. LOA acceptance only records acceptance and emits the Contracts handoff reference; it does not activate contract/site access.

## Explicitly quarantined

Invitation lifecycle, bid replacement/withdrawal, post-submission addenda, deadline equality/extensions, cancellation/re-tender, technical visibility before opening, universal quorum, exceptional requalification, price arithmetic/rounding, expired-paid/free-invitation overlap, and production encryption/signature protocols.
