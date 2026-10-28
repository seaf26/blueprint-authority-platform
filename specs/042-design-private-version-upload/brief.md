# Task 042 — Upload an exact private file version to a Design revision reservation

**Status:** implemented and locally verified; owner review pending.

## Brief
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` plus preserved uncommitted local work.
- **Owned files:** Controlled Evidence upload/storage/repository/service files; Design upload use-case/controller/route; matching Design OpenAPI operation; focused API tests; this task's brief and verification record.
- **Authority:** accepted PL-05 exact-file-version contracts (`085fb04`); D-02 task evidence and BA-D02/BA-D03 source criteria; existing Design revision upload permission/appointment/assignment behavior.
- **Acceptance:** an authenticated, currently assigned Design Engineer can upload bytes only to an active reservation in their project/discipline; bytes are stored under the existing private local disk, checksummed after storage, and represented by immutable version metadata; uploader, company, project, exact reservation ID/business version and server time are server-derived; identical command retries return the original version, changed-command reuse conflicts; unauthorized, expired, or missing reservation attempts write no metadata/object; no storage locator, checksum, URL, or bytes are returned.
- **Checks:** TDD route tests for allow/deny, exact metadata, private placement, replay/conflict and no-orphan behavior; full API suite; Pint; PHPStan; OpenAPI lint and contract validation; route check; `git diff --check`.
- **Follow-on:** Task 043 adds the dashboard upload-and-attach flow over the separate upload and bind commands. Private reviewer viewing remains dependent on the separately specified Autodesk/provider access contract; no direct file route is implied.

## Boundaries
Use the existing private local filesystem adapter only. Do not configure S3/Autodesk or another provider. Add no application file-size limit, allowed-format policy, retention/deletion rule, public download route, signed URL, Autodesk viewer or file delivery behavior. The upload records a FileVersion; the existing exact-version attach command remains a separate step.
