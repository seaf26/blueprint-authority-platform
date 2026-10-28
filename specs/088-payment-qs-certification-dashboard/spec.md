# QS certification queue and dashboard

## Goal

Give an authorized Consultant Quantity Surveyor a clear way to find submitted quantity claims on an exact Contract and certify or reduce the submitted quantity through the verified PAY-IPC-03A command.

## Scope and rules

- The queue is scoped to one exact Project + Contract; there is no global or unfiltered queue.
- Return only submitted claims with no QS decision, and only when the current Contract grant, effective Consultant Execution appointment, active signed Contract, and completed three-party handover still pass.
- Display only information needed for quantity review: claim/version, submitted time, work item, unit, submitted quantity, and allowed supporting evidence references if the existing API contract permits it. Do not expose object-storage internals or unnecessary Contractor account details.
- The dashboard submits canonical decimal strings and the exact claim/business/concurrency versions to the existing QS command. A reduced quantity requires a reason; a full quantity may omit it.
- Keep BFF authentication and CSRF/origin protections. Keep retries idempotent and retain the same key after ambiguous outcomes.
- Use the adopted dashboard shell, shared controls, semantic tokens, loading/empty/error/denied states, and keyboard-accessible forms. Do not add a second theme or shared UI primitives unless a separately tested component is genuinely required.
- Do not introduce money, rates, due dates, RE certification, Owner approval, bank payment or paid states.
- This is local evidence only. Story/gate completion and Seaf's final acceptance stay open.

## Acceptance

1. An authorized QS can open the queue for an exact permitted Contract; unauthorized or stale scope is denied.
2. Other users/companies cannot see the queue, and the queue omits object storage locators and unnecessary Contractor identity.
3. The form displays the submitted quantity and exact work item/unit, validates the quantity/reason, and sends exact versions with idempotency.
4. Success removes the claim from the pending queue and shows the returned decision; ambiguous retry does not create a second decision.
5. API, BFF, and UI contract tests prove the flow. Existing Claim/QS API tests remain green.

## Evidence

Focused isolated-MySQL queue tests, dashboard data/BFF route tests, existing QS command regression tests, strict lint/type/build, Payments contract tests and OpenAPI lint, plus `git diff --check`.
