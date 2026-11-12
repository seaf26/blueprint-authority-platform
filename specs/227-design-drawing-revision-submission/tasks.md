# D-01 — Design drawing revision submission transaction scope

## Status

- **D-01: Open / unverified.** Do not mark complete until the coordinated API/MySQL verification and independent review pass.

## Verification mapping

| Acceptance area | Source | Verification state |
| --- | --- | --- |
| Project and Drawing are locked and revalidated in the write transaction before discipline authority is derived | `SubmitDesignDrawingRevision`; Project and Design drawing repositories | Regression source added; unrun |
| Missing current Project or Drawing causes no submission, audit, or outbox write | `DesignTransmittalTest::test_design_drawing_submission_rejects_unavailable_locked_project_or_drawing_without_writes` | Regression source added; unrun |
| Revision and exact original FileVersion remain current through the write | Design revision and Controlled Evidence repositories | Regression coverage exists for unavailable source; lock path added; unrun |

## Checkpoint

- Base revision: `188758decc53b132f82b2d5d54834f0c36b3f234` on `dev`.
- Implementation checkpoint: `32be0f1` (`Lock current Design submission scope`), pushed to `github/dev`.
- Owned changes: project read/reference locking, Design drawing locking, optional FileVersion row lock, submission transaction revalidation, API regression source, spec and this mapping.
- Allowed checks: PHP syntax and `git diff --check` only. Do not run tests, validators, lint, typecheck, build, DB, browser, or Notion checks for this task.
- Check result: `php -l` passed for every changed PHP source; `git diff --check` passed. No other checks were run.
- Next dependency: coordinated verification and independent review; D-01 stays open until those pass.
