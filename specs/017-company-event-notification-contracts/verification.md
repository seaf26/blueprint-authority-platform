# Verification: company event notification contracts

## Checkpoint and authority

Task: PL-01 / spec 017. Accepted base: `18dc5999beb00db5b18eb360b81f71cf0f2951e1`. Branch: `feature/pl-01-company-event-notification-contracts`. Fresh verifier reviewed implementation commit `dcc458833af1e999c409e407a0633591c91fb254` and committed its first corrections at `46f35a4b139a903ee0c68c73aeb273b4361cd257`. This follow-up closes the two missing producer-kind paths within the same approved ownership. The concrete approved brief is [Connect company events to safe notifications](https://app.notion.com/p/402364308dec81ffb9c7f27ec9503560).

| Source authority | Contract trace |
| --- | --- |
| [COM-01 §§3–4, 6–7](https://app.notion.com/p/400364308dec818db658c21ef2d7b9ca) | historical committed event, current named recipient, one logical notice, route/consumer checkpoint, independent channel truth, restricted replay |
| [BA-C05 AC1–7](https://app.notion.com/p/400364308dec815ba12cded69ad47b34) | partial internal probes for scoped notice visibility, retry and non-effects; full runtime story remains open |
| [Access delegation §§4–6](https://app.notion.com/p/401364308dec81dc966cd6b297021f18) | exact invitation audit/outbox/receipt and safe reset/compromise boundaries |
| [Company recovery §§4–5](https://app.notion.com/p/401364308dec813191dacfcb51ba21bd) | targeted containment and minimal warning at a supplied safe destination, without private case disclosure |
| [Role matrix §§2, 4–5](https://app.notion.com/p/401364308dec8176b750e7d3894f28b9) | named company/scope authority; a role title or administrative capability alone is no recipient grant |

Historical producer proof is separate from current notice authority. The four accepted producer families feed `deriveCommittedCompanyEvents`: access delegation `INVITATION-CREATE-VALID` and `GRANT-ISSUE-DESIGN-VALID` through `deriveCommittedEffect`; company recovery `command:case-containment` and `command:case-replacement` through `deriveCommittedEffect` and `commitDerivedEffect`; first administrator `command:activate:owner-a` through `deriveFirstAdministratorEffect` and `commitFirstAdministratorEffect`; session `ADMIN-ALLOW` and `INVALIDATE-ALLOW` through their accepted derivation and commit simulators. The adapter checks the simulator's resulting committed audit, outbox and receipt records rather than merely its success label. Access delegation has no commit simulator: each of its two separate synthetic historical audit/outbox/receipt triplets must exactly equal its source derivation. That is the proof limit for that producer.

The grant event is `access.grant.changed` from an accepted design grant issue; the company-access event is `identity.company-access.committed` from a committed replacement recovery. Each has an exact event/version/fingerprint/company binding and a distinct **unresolved** route with `purpose: null`, no recipients or channels, no notice, and an unacknowledged checkpoint. This proves ingestion of the producer kind without selecting the unapproved company recipient/purpose/channel policy. The source helper's grant/change event also covers issue, narrow and revoke kinds by the same versioned event envelope; this fixture exercises one accepted issue, not every variant.

The captured historical result is frozen and is reused by retry probes after the original access actor's source facts change. Current recipient facts, destination status and provider reconciliation are separate synthetic inputs. The proposed consumer checkpoint binds `company-notification/v1`, producer-qualified identity, event version, source fingerprint and route ID/version. `processed` means logical notice materialization for that route; it is not a claim that every channel delivered. Each other required route keeps its own unresolved checkpoint. Logical notice identity uses producer-qualified event, named recipient and exact purpose. The source payload, case/company mapping and original producer records remain unmodified.

## Fresh findings and corrections

The verifier first observed failing focused probes, then corrected the root causes:

1. Current revocation removed historical notices. Notice materialization now uses committed route facts; current disclosure and retry filter without erasing history. A frozen historical capture lets retry avoid recomputing the original actor's consumed authority.
2. Routes and session scope accepted incomplete or conflicting bindings. Ready routes now bind the exact event version/fingerprint, company, named recipient and versioned public-to-authority company mapping; missing or duplicate facts remain unresolved. Consumer checkpoints include the consumer and event version.
3. Generic recipient flags could stand in for authority, and interactions lacked a requesting actor. Exact-purpose current authority facts are required, a contained beneficiary can receive only the minimal warning at a verified in-app destination, another independent current ordinary fact remains usable, and attachment reads are denied because no file proof exists.
4. A second required route could duplicate one event/recipient/purpose notice. The stable notice tuple is independent of route version, and duplicate tuples are rejected while a distinct unresolved route can recover without replacing its successful sibling.
5. Provider states relied on self-labelled receipt strings. Accepted/delivered outcomes now require separate synthetic evidence bound to the exact attempt; foreign and duplicate receipts fail. Uncertain acceptance remains uncertain until exact supplied reconciliation confirms acceptance or non-acceptance. Retry after negative reconciliation rechecks current authority and destination; recorded success is not resent.
6. A preexisting conflicting producer record could be composed with a fresh one. The historical capture requires exactly one matching logical audit, outbox and receipt. Declarative rejected-event labels were removed; actual rejected/consumed producer source variants are tested.
7. The follow-up found no grant-change or company-access source selection. It now calls the accepted grant derivation and replacement recovery commit simulator, proves their exact event kinds, and keeps both routes unresolved. Altered grant historical receipts and already-consumed recovery cases cannot produce successful events.

## Final local evidence (Node v22.23.2)

| Exact command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-company-event-notification.test.mjs` | Exit 0; 24/24 focused tests, 0 failures after the follow-up. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-company-event-notification.mjs` | Exit 0; additive fixture validator passed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Exit 0; aggregate contract validator passed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-phase-integration.mjs` | Exit 0; phase integration validator passed. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi --prefix contracts` | Exit 0; all 9 public OpenAPI documents linted. |
| `git diff --exit-code 18dc5999beb00db5b18eb360b81f71cf0f2951e1 -- contracts/openapi docs/baseline/source-manifest.md` | Exit 0; accepted OpenAPI and source manifest unchanged. |
| `rg -n '^\s+operationId:' contracts/openapi -g '*.yaml' \| wc -l` | 68 aggregate public operations. |
| `git diff --name-only 18dc5999beb00db5b18eb360b81f71cf0f2951e1` | Only the 12 approved owned/additive files and narrow registration/README edits. Prior accepted schemas, fixtures and tests unchanged. |
| `git diff --check` | Exit 0; no whitespace errors. |
| `lsof -nP -iTCP -sTCP:LISTEN \| rg 'blueprint\|node\|php' \|\| true` | No matching listener; no server or browser pane was used. |

The first review's full cumulative master run was captured with `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs > /tmp/blueprint-company-event-master-verifier.tap 2>&1`: exit 0, **338/338 tests passed**, 0 failures, 0 skipped, duration `110471.698291 ms`. After the grant and company-access correction, one new final cumulative run was captured with `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs > /tmp/blueprint-company-event-master-followup.tap 2>&1`: exit 0, **339/339 tests passed**, 0 failures, 0 skipped, duration `111805.868333 ms`. Each count came from its captured TAP tail; neither suite was rerun to obtain counts.

## Remaining proof limits

This is an internal pure contract and synthetic fixture. It does not prove a live MySQL transaction/outbox or concurrent workers, Redis/queue leasing, provider acceptance/delivery, actual destination verification, browser/API access, runtime send-versus-revocation races, or operational replay authentication. BA-C05's complete company recipient/channel/template matrix, exact source links/actions/due times (AC2), queue reassignment (AC3), and live transaction/delivery behavior (AC1/AC5–7) remain unproven. No production checkpoint protocol, provider idempotency, retention or reminder policy is selected. Hosted GitHub api/contracts/web checks and Seaf's review of the exact published commit remain for the root owner; PL-01 is not accepted or complete here.
