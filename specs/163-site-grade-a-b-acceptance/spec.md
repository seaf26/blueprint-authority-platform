# E-02 — Grade A/B acceptance integrity

## Checkpoint

- **Task:** E-02 — Grade A/B acceptance; implementation checkpoint, not task acceptance.
- **Current revision:** `4c17621` on `dev`; this checkpoint's changes remain uncommitted in the shared checkout.
- **Owner scope:** immutable Grade A/B decisions, one accepted-quantity source per accepted inspection with no overclaiming, and a visible non-blocking Grade B condition.
- **Owned files:**
  - `apps/api/database/migrations/2026_11_07_000030_harden_site_grade_ab_decision_integrity.php`
  - `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`
  - `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx`
  - `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claims.tsx`
  - `apps/web/src/lib/i18n/dashboard-locale.ts`
  - `apps/web/scripts/payment-claim-quantity.test.mjs`
  - `specs/163-site-grade-a-b-acceptance/spec.md`
  - `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`
- **Required contracts:** Site decision/accepted-quantity schema, `RecordGradeABDecision`, `ReadScopedSiteInspection`, `SiteAcceptedQuantityForPaymentReader`, and the existing IPC claim/queue projections. No new HTTP contract is planned.

## Accepted behavior

1. An authorized appointed Consultant Site Engineer may record one Grade A or Grade B decision only for a currently claimed inspection against the exact current signed Contract work item, handover, approved drawing, private evidence, and supplied inspection version.
2. Grade and reason are append-only facts. Grade A has no reason or condition; Grade B has one nonblank reason which is the immutable open-condition description, assigned to the awarded Contractor. Decision, accepted quantity, and idempotency receipt business versions begin at one and cannot be updated or deleted.
3. Each accepted Grade A/B result creates exactly one accepted-quantity row linked one-to-one to that inspection and decision. The write remains idempotent by command fingerprint, is lock-aware, and only accepts a positive quantity within the cumulative exact signed work-item total.
4. Grade B remains an accepted, claimable quantity. Its immutable open condition is visible in the scoped Site detail and is carried as a read-only IPC snapshot to Contractor, QS, and RE views; it must not block an IPC submission, QS review, or RE certification.
5. Grade C/D, payment calculation/certification amounts, email, signatures, deployment, and any Grade B condition closure workflow are outside this task.

## Source reconciliation and current behavior

The immutable-update/delete triggers, unique decision and accepted-quantity links, work-item row lock, idempotent command receipt, and cumulative signed-quantity check already protect Grade A/B history and quantity availability. The hardening migration also rejects Grade A reasons, blank or mismatched Grade B reason/condition facts, and zero decision/quantity business versions at the database boundary; a deferred MySQL regression source covers those cases. IPC claim options support partial claims while capping the total against each accepted source, so repeated claims cannot exceed the accepted quantity. No one-claim-only rule is added.

Grade B conditions already appear in Site detail and as read-only IPC snapshots. The Contractor IPC claim option carries the exact inspection reference, but the condition card did not let the Contractor open that Site record for follow-up. This checkpoint adds a localized link to the exact inspection detail from Grade B claim options. The existing Site route independently rechecks the Contractor's submitted-inspection scope. The link creates no condition command, closure rule, new IPC gate, or payment eligibility rule. Existing QS/RE warning copy continues to state that the condition does not block certification.

## Dependencies and synthetic preview data

- **Existing sources:** signed Contract work item with `contracted_quantity`, completed handover, approved Contractor drawing, Site inspection, exact private photo evidence, current execution appointment, and scoped grants.
- **Local synthetic preview:** `LocalSiteAcceptancePreviewSeeder` provides the Site Consultant (`execution-site-engineer`) with `site.ir.grade-a` and `site.ir.grade-b`, plus the awarded Contractor Site Manager. Preview login identities are maintained in the existing local preview role map; credentials remain environment-held and are not written here.
- **Downstream read-only consumers:** `EloquentSiteAcceptedQuantityForPaymentReader`, Contractor IPC options, QS queue, and RE queue/certification projection.

## Deferred verification

Per the owner's current code-first batch instruction, no tests, lint, static analysis, typecheck, build, browser walkthrough, migration run, or commit is executed in this checkpoint. The later bulk verification must cover:

1. MySQL insert rejection for Grade A reason, blank/mismatched Grade B reason/condition, and zero decision/quantity business versions.
2. Existing immutable update/delete checks for Grade A and Grade B decision/quantity/command rows.
3. Idempotent retry and concurrent cumulative signed-quantity cap checks.
4. Persisted Grade A/B-to-IPC journey, including Grade B condition visibility and non-blocking Contractor/QS/RE submission and certification.
5. English and Arabic authenticated preview walkthroughs using the synthetic roles above.
6. Contractor Grade B follow-up link opens the exact authorized Site inspection while preserving IPC claim availability.

## Unresolved decisions

- Grade B closure evidence, responsible reviewer/authority, and whether closure requires a reinspection are intentionally unselected. This checkpoint creates no closure policy or command.
- E-02 remains open pending its dependency and owner review; this specification does not mark any tracker task Done.
