# Server-issued Site inspection number — task checklist

- [x] Confirm BA-E01 AC1 gap in the current Site acceptance matrix.
- [x] Document current behavior, sequence semantics, data sources, local roles, dependencies, acceptance criteria and deferred bulk verification.
- [x] Add a nullable legacy-compatible immutable integer number to inspection requests, unique within each Contract.
- [x] Allocate the next Contract-scoped number under the existing Contract row lock for Contractor submissions and Grade C correction creation; persist it atomically with command results.
- [x] Project the number to authorized submission result, Contractor history/detail and Consultant queue; preserve legacy rows without numbers.
- [x] Update OpenAPI and authenticated BFF parser/types.
- [x] Show the number in English and Arabic Site views using locale-aware formatting.
- [x] Add API/Web regression sources for sequential submit, exact replay, same-Contract concurrent submissions, rollback, immutable numbers, Grade C correction, Grade D redo, and bilingual display; do not run them during coding.
- [x] Update local BA-E01 evidence only; leave task status unchanged.
- [ ] Defer all tests, static checks, build, route coverage and browser verification to bulk phase.
