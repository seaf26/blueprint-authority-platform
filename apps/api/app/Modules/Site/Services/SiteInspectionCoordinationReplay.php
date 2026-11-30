<?php

namespace App\Modules\Site\Services;

use App\Support\Json;

/** Validates that an idempotent coordination receipt still names its live source pair. */
final class SiteInspectionCoordinationReplay
{
    /** @param list<array{recordId:string,businessVersion:int}> $refs
     * @param  list<array<string,mixed>>  $overlaps
     * @return list<array<string,mixed>>|null
     */
    public static function matchingPair(array $refs, array $overlaps): ?array
    {
        if (count($refs) !== 2 || count(array_unique(array_column($refs, 'recordId'))) !== 2) {
            return null;
        }
        foreach ($overlaps as $overlap) {
            $pair = $overlap['inspections'] ?? null;
            if (! is_array($pair) || count($pair) !== 2 || ! self::sameInspectionSet($refs, $pair)) {
                continue;
            }

            return $pair;
        }

        return null;
    }

    /** @param list<array{recordId:string,businessVersion:int}> $refs
     * @param  list<array<string,mixed>>  $pair
     * @return list<array<string,mixed>>
     */
    public static function orderedPair(array $refs, array $pair): array
    {
        $ordered = [];
        foreach ($refs as $ref) {
            foreach ($pair as $item) {
                $source = $item['inspectionRef'] ?? null;
                if (is_array($source) && ($source['recordId'] ?? null) === $ref['recordId']
                    && ($source['businessVersion'] ?? null) === $ref['businessVersion']) {
                    $ordered[] = $item;
                    break;
                }
            }
        }

        return count($ordered) === 2 ? $ordered : [];
    }

    /** @param array{decision_type:string,reason:string,contractor_instructions:array<string,string>} $input
     * @param  list<array<string,mixed>>  $expectedRefs
     */
    public static function matchesDecision(
        object $row,
        string $projectId,
        string $actorId,
        string $companyId,
        array $input,
        array $expectedRefs,
        string $fingerprint,
    ): bool {
        if (($row->project_id ?? null) !== $projectId
            || ($row->coordinator_customer_account_id ?? null) !== $actorId
            || ($row->coordinator_company_id ?? null) !== $companyId
            || ($row->decision_type ?? null) !== $input['decision_type']
            || ($row->reason ?? null) !== trim($input['reason'])
            || (int) ($row->business_version ?? 0) !== 1
            || ! is_string($row->command_fingerprint ?? null)
            || ! hash_equals($row->command_fingerprint, $fingerprint)) {
            return false;
        }

        try {
            $savedRefs = json_decode((string) $row->inspection_refs, true, 512, JSON_THROW_ON_ERROR);
            $savedInstructions = json_decode((string) $row->contractor_instructions, true, 512, JSON_THROW_ON_ERROR);
        } catch (\Throwable) {
            return false;
        }

        $instructions = $input['contractor_instructions'];
        ksort($instructions);
        if (! is_array($savedInstructions)) {
            return false;
        }
        ksort($savedInstructions);

        return Json::sameValue($savedRefs, $expectedRefs) && Json::sameValue($savedInstructions, $instructions);
    }

    /** @param list<array{recordId:string,businessVersion:int}> $refs
     * @param  list<array<string,mixed>>  $pair
     */
    private static function sameInspectionSet(array $refs, array $pair): bool
    {
        foreach ($refs as $ref) {
            $found = false;
            foreach ($pair as $item) {
                $source = $item['inspectionRef'] ?? null;
                if (is_array($source) && ($source['recordId'] ?? null) === $ref['recordId']
                    && ($source['businessVersion'] ?? null) === $ref['businessVersion']) {
                    $found = true;
                    break;
                }
            }
            if (! $found) {
                return false;
            }
        }

        return true;
    }
}
