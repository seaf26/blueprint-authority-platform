# Site evidence previews and drawing decision history

## Goal

Make existing Site evidence easier to inspect in the dashboard and keep a Contractor's prior drawing return reasons discoverable after resubmission.

## Requirements

1. Add in-page previews for RFI question/answer attachments, daily-report photos, and completed meeting-action evidence where an existing authenticated protected download route already exists.
2. Reuse `SiteEvidencePreview`: same-origin session-bound fetch, `no-store`, `nosniff`, signature-verified PDF/JPEG/PNG/WebP, 20 MiB limit, object-URL cleanup, and a protected open/download fallback.
3. Add a read-only Contractor drawing-series history showing immutable prior `rejected` and `revise-and-resubmit` decisions for drawings submitted by the current Contractor company under the active Contract and authorized discipline scope.
4. The history must derive membership and scope server-side, preserve exact drawing/review version references, and conceal out-of-scope records. It adds no mutation, appeal, correction, approval, signature, or legal effect.
5. Keep English and Arabic UI copy in the dashboard locale dictionaries and preserve RTL behavior.

## Boundaries

- Do not create a new evidence route for surfaces without one; this includes drawing-file preview in the drawing review queue and meeting-minute issued files.
- Do not change Site workflow state, permission grants, approval meaning, or external effects.
- Synthetic data only. No signing, email, deployment, or production effects.

## Acceptance

- Existing protected downloads for RFI attachments, daily-report photos, and meeting-action evidence can be previewed inline, with unsupported or oversized bytes falling back to the protected link.
- Contractor history includes consumed negative-review parents for the current company/Contract/authorized discipline and excludes other companies, Contracts, disciplines, malformed links, and non-negative decisions.
- Existing APIs remain authoritative; the client cannot select history membership.
- Focused API, contract, Web route/component, localization, static, type, and build checks pass. No authenticated browser walkthrough is claimed unless one is performed.
- Owner review remains required before marking Site acceptance Done.
