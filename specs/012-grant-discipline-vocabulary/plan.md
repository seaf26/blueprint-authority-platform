# Plan

1. Add closed Design taxonomy, v3 grant, and synthetic fixture schemas without
   modifying accepted v2 schemas or fixtures.
2. Put the v3 source facts, direct read cases, conversion cases, and HTTP cases
   in one additive synthetic fixture.
3. Share complete-grant matching between direct Design-read evaluation and the
   permitted-project evaluator. Require current principal, grant, project,
   role, and effective Design appointment facts from the same fixture.
4. Add the Design-only `design_discipline` selector, validate it against phase
   and legacy `discipline`, and bind it to pagination context.
5. Run focused, cumulative, validator, OpenAPI, legacy-byte, and Git checks.
