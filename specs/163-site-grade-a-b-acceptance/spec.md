# E-02 — Grade A/B acceptance integrity

## Checkpoint

- **Task:** E-02 — Grade A/B acceptance; implementation checkpoint, not task acceptance.
- **Current revision:** `5470a1d` on `feature/blueprint-completion`; implementation changes remain uncommitted in the preserved worktree.
- **Owner scope:** immutable Grade A/B decisions, once-only claimable accepted quantity, and a visible non-blocking Grade B condition.
- **Owned files:**
  - `apps/api/database/migrations/2026_11_07_000030_harden_site_grade_ab_decision_integrity.php`
  - `specs/163-site-grade-a-b-acceptance/spec.md`
- **Required contracts:** Site decision/accepted-quantity schema, `RecordGradeABDecision`, `ReadScopedSiteInspection`, `SiteAcceptedQuantityForPaymentReader`, and the existing IPC claim/queue projections. No new HTTP contract is planned.

## Accepted behavior

1. An authorized appointed Consultant Site Engineer may record one Grade A or Grade B decision only for a currently claimed inspection against the exact current signed Contract work item, handover, approved drawing, private evidence, and supplied inspection version.
2. Grade and reason are append-only facts. Grade A has no reason or condition; Grade B has one nonblank reason which is the immutable open-condition description, assigned to the awarded Contractor. Decision, accepted quantity, and idempotency receipt business versions begin at one and cannot be updated or deleted.
3. Each accepted Grade A/B result creates exactly one accepted-quantity row linked one-to-one to that inspection and decision. The write remains idempotent by command fingerprint, is lock-aware, and only accepts a positive quantity within the cumulative exact signed work-item total.
4. Grade B remains an accepted, claimable quantity. Its immutable open condition is visible in the scoped Site detail and is carried as a read-only IPC snapshot to Contractor, QS, and RE views; it must not block an IPC submission, QS review, or RE certification.
5. Grade C/D, payment calculation/certification amounts, email, signatures, deployment, and any Grade B condition closure workflow are outside this task.

## Current behavior and demonstrated gap

The existing command, unique rows, work-item row lock, command receipt, immutable-update/delete triggers, Site projection, payment reader, and IPC queues already cover the main E-02 flow. Source review found a persistence-boundary gap: `site_grade_ab_decision_validate_insert` accepts a Grade A row with a reason and a Grade B row whose reason is blank or differs from the stored condition description; both decision and accepted-quantity `business_version` values can also start at zero. The HTTP validator prevents those inputs on the normal route, but the immutable database history needs the same invariant.

The narrow migration replaces only that insert-validation trigger. It does not alter any existing row, API response, permission, IPC behavior, or Grade B lifecycle.

## Dependencies and synthetic preview data

- **Existing sources:** signed Contract work item with `contracted_quantity`, completed handover, approved Contractor drawing, Site inspection, exact private photo evidence, current execution appointment, and scoped grants.
- **Local synthetic preview:** `LocalSiteAcceptancePreviewSeeder` provides the Site Consultant (`execution-site-engineer`) with `site.ir.grade-a` and `site.ir.grade-b`, plus the awarded Contractor Site Manager. Preview login identities are maintained in the existing local preview role map; credentials remain environment-held and are not written here.
- **Downstream read-only consumers:** `EloquentSiteAcceptedQuantityForPaymentReader`, Contractor IPC options, QS queue, and RE queue/certification projection.

## Deferred verification

Per the owner’s current code-first batch instruction, no tests, lint, static analysis, typecheck, build, browser walkthrough, migration run, or commit is executed in this checkpoint. The later bulk verification must cover:

1. MySQL insert rejection for Grade A reason, blank/mismatched Grade B reason/condition, and zero decision/quantity business versions.
2. Existing immutable update/delete checks for Grade A and Grade B decision/quantity/command rows.
3. Idempotent retry and concurrent cumulative signed-quantity cap checks.
4. Persisted Grade A/B-to-IPC journey, including Grade B condition visibility and non-blocking Contractor/QS/RE submission and certification.
5. English and Arabic authenticated preview walkthroughs using the synthetic roles above.

## Unresolved decisions

- Grade B closure evidence, responsible reviewer/authority, and whether closure requires a reinspection are intentionally unselected. This checkpoint creates no closure policy or command.
- E-02 remains open pending its dependency and owner review; this specification does not mark any tracker task Done.
