# Verification — live dashboard route boundary

## Baseline

- Starting revision: `9865b4b162aa4c24c03dc08a7997d7cec0b6cb8e` on `feature/only-live-dashboard-routes`.
- New task branch: `feature/only-live-dashboard-routes`.
- The original project checkout and prior feature worktree are untouched.
- Installed web stack: Next.js 16.4.2. The task's referenced documentation path is not distributed in this isolated worktree's npm package; the matching 16.4.2 local Proxy guide was read from the available local dependency cache before implementation.

## Results

- Read the matching Next.js 16.4.2 Proxy guide before implementation. It requires `src/proxy.ts` to export one Proxy function and permits a static `/dashboard/:path*` matcher; Proxy remains separate from application session and authorization checks.
- Added the Proxy boundary for these template-only first path segments: `academy`, `calendar`, `chat`, `coming-soon`, `crm`, `crm-v1`, `default-v1`, `ecommerce`, `file-manager`, `finance`, `finance-v1`, `infrastructure`, `invoice`, `kanban`, `logistics`, `mail`, `patient-monitoring`, `productivity`, `products`, `profile`, `roles`, `tasks`, and `users`.
- The boundary matches only the first segment after `/dashboard` and redirects blocked routes to `/dashboard/default?notice=template-route`. The Projects page renders a neutral, data-free notice for that redirect.
- Preserved `/dashboard`, `/dashboard/default`, `/dashboard/projects/**`, `/dashboard/site/**`, and `/dashboard/tenders/**`. `/dashboard/billing` is also intentionally preserved: it is a real current-company subscription surface backed by `companySubscription`, not a template fixture page; the existing foundation tests cover its scoped BFF behavior.
- TDD RED: `node --test scripts/dashboard-route-boundary.test.mjs` first failed because the boundary module did not exist, then failed because the redirect helper export did not exist. Both failures were expected missing-feature failures.
- Focused tests: `node --test scripts/dashboard-route-boundary.test.mjs` passed, 5/5. They cover every blocked route family, preserved live families including billing, exact segment boundaries, unknown-path pass-through, and the redirect target/query.
- Full web foundation suite: `npm run test:foundation` passed, 128/128.
- Changed-file lint: `npx biome lint src/proxy.ts src/dashboard-route-boundary.mjs scripts/dashboard-route-boundary.test.mjs 'src/app/(main)/dashboard/default/page.tsx'` passed; 4 files checked.
- TypeScript: `npm run typecheck` passed (`next typegen && tsc --noEmit`).
- Production build: `npm run build` passed with Next.js 16.4.2; the build reports `ƒ Proxy (Middleware)`.
- Diff hygiene: `git diff --check` passed.
- Browserless runtime smoke: on a private development server at `127.0.0.1:3019`, `HEAD /dashboard/finance?account=sample` returned `307 Location: /dashboard/default?notice=template-route`. `HEAD` requests for `/dashboard/projects/project-123`, `/dashboard/not-a-product-route`, and `/dashboard/userspace` bypassed the Proxy and reached the existing unauthenticated-layout redirect to `/auth/v2/login`; no template notice was added. The private dev server was stopped after the check.
- Fresh independent verification of implementation commit `031a8cf` passed: focused route tests 5/5, web foundation tests 128/128, changed-file Biome (4 files), TypeScript, production build, runtime redirect/non-interception smoke, and diff hygiene all passed. The reviewer found no confirmed issue requiring a code change. The result was integrated locally as `c5a7d79` on `feature/site-rfi-answer-inspection-link`; no push or deployment occurred.

## Limits

- This prevents access to template-only sample pages. It does not implement the corresponding HR/finance/CRM capabilities.
- API authorization and session checks remain the source of access control.
- This task does not complete any workflow story or require external services.
- The runtime smoke used no signed-in session or live API. It proves the Proxy redirect and its non-interception of allowed/unknown paths; the existing dashboard catch-all remains unchanged and is the not-found behavior once normal session handling has completed.
- Owner review remains open; this implementation and verification do not mark the related product stories complete.
