# One-time Platform Tender setup bootstrap

## Decision and boundary

The owner approved one audited, one-time bootstrap for a named existing eligible
Platform account. It grants only `platform-tender-operations` with
`tender.setup.manage`, scoped to that account's Platform company. The command is
not executed by this task and it creates no account, seed data, catalogue value,
criteria content, or general grant-provisioning API.

The bootstrap command must require the exact existing account UUID, a non-empty
owner-approval reference, reason, and explicit future effective-until timestamp.
It serializes on a singleton bootstrap state, revalidates the target under that
lock, writes the grant, audit, bootstrap receipt, and outbox event atomically,
and allows only an exact retry to return the recorded effect. A changed retry,
existing matching authority, missing/inactive/non-Platform target, invalid inputs,
or previous consumption fails without an additional effect.

## Explicit non-goals

No HTTP grant/revoke endpoint or dashboard is added. Specs 015/016 define only
synthetic first-administrator/protected-administration contracts; they do not
select production fresh-authentication or independent-approval issuance and
duty-separation protocol. Later grants remain blocked on that protected flow.

## Superseding owner decision — 2026-10-28

The later owner decision supersedes the earlier no-HTTP-endpoint sentence only:
the exact Tender catalog/criteria permission may be issued or revoked through
the authenticated protected Platform administration API defined in
`specs/100-protected-platform-tender-setup-admin/spec.md`. The API uses current
stored Platform authority and allows only the existing
`platform-tender-operations` / `tender.setup.manage` grant. The one-time
bootstrap protocol above remains unchanged and must not be executed as part of
implementing or verifying the later API.
