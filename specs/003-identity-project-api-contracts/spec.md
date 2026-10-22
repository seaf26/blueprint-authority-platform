# PL-01 current-user and permitted-project API contracts

## Scope

Define the customer-read API agreement only: current user, permitted project list, and permitted project detail. The contract uses the accepted `project.read` facts and contains no live endpoint, authentication package, policy, database, or dashboard work.

## Acceptance criteria

- `GET /api/v1/me`, `GET /api/v1/projects`, and `GET /api/v1/projects/{projectId}` require bearer authentication with no public alternative.
- Public data is closed and minimal: current user identity or project reference only. Project list and detail use identical project vocabulary.
- Every list item and detail response derives from a single complete current `project.read` grant tuple. Company, tender, and contract scope alone do not discover a project.
- Phase and discipline only narrow context; omission needs the matching `ALL_*` grant restriction. Record state is authoritative server context, not request input; absent server state fails a restricted grant.
- Safe `401`, `403`, `404`, `400`, and `503` errors have stable code, safe message, and retryability. Missing and inaccessible projects share `404`.
- Pagination is ID-ordered, bounded at 100 (default 25), filters/deduplicates before pagination, has no total, and rechecks access on every page.

## Criterion mapping for this slice

The source story criteria below are numbered in handoff order. Evidence describes a **contract or synthetic read example**, not a verified live criterion. Exact cases and checks are listed in `verification.md`.

| Source criterion | Relevant contract portion | Remainder outside this slice |
| --- | --- | --- |
| [BA-C01-AC04](https://app.notion.com/p/400364308dec81d4a8cecfe13c3ddfc1) | `/me` has one company ID; rival project detail uses the same safe `404` as a missing project. | No UI denial or other party's child-record access is exercised. AC01–03 concern account creation, duplicate protection and dual appointments; this API does not verify them. |
| [BA-C02-AC02, BA-C02-AC03, BA-C02-AC04, BA-C02-AC05, BA-C02-AC07](https://app.notion.com/p/400364308dec81eea7e3e1e8cc089112) | The project-read API accepts only a current complete grant tuple; examples cover allowed, absent, expired, revoked, wrong-context, mixed-grant, platform and billing-only cases. AC04 is represented only by the read effect after revocation. | No role-grant save/change, UI action, business mutation, audit history, project approval, or cross-company confidential record API is implemented. AC01 and AC06 are outside this read slice. |
| [BA-C03-AC01, BA-C03-AC02, BA-C03-AC06](https://app.notion.com/p/400364308dec816d8350f2883a1e3f41) | Project-scope isolation and cross-company Consultant project access are preconditions; a changed-access cursor rechecks current grants. | The criteria concern competing contractors' bid/shop/IR/IPC records, Owner/Execution Consultant access to those records, and another company's subscription independence. No BA-C03 criterion is established by this project-reference API. AC03–05 are outside scope. |
| [BA-C08-AC01, BA-C08-AC03](https://app.notion.com/p/400364308dec81228b04ea8abda55fa6) | `data_as_of` and a permitted project-reference list can feed a later portfolio or queue. | No status/blocker/approval/inspection/payment counts, source-linked count detail, assigned actions, role queue or refresh behavior exists here. No BA-C08 criterion is established; AC02 and AC04 are also outside scope. |
| [BA-C09-AC03, BA-C09-AC04](https://app.notion.com/p/400364308dec8133b504e93a488fc271) | Consultant project-reference examples require a matching project grant, Design appointment, phase and discipline; ended appointment and missing grant deny that reference. | Sign-in, design workspace and discipline records are not implemented; AC01 project creation and AC02 appointment saving are outside this read API. |
| [DEC-24](https://app.notion.com/p/400364308dec81188646cf4f8a91cd3b) | `/me` carries one company; multiple complete same-company grants are evaluated separately; billing and platform privileges do not supply project-read authority. | Live grant enforcement and record-level separation-of-duties denial remain elsewhere. |

## Boundaries

Lifecycle-to-record-state mapping, appointment/departure detail, JWT implementation, revocation races, SQL policies, browser transport, and frontend rendering remain unresolved or separate implementation work.
