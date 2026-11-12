<?php

namespace App\Modules\Site\Services;

/** Deterministic overlap matching for already-authorized current inspection sources. */
final class SiteInspectionOverlapMatcher
{
    /**
     * @param  list<array<string, mixed>>  $items
     * @return list<array{locationGrid:string, inspections:list<array<string,mixed>>}>
     */
    public function find(array $items): array
    {
        $overlaps = [];
        $count = count($items);
        for ($left = 0; $left < $count; $left++) {
            $a = $items[$left];
            for ($right = $left + 1; $right < $count; $right++) {
                $b = $items[$right];
                if (($a['contractorCompanyId'] ?? null) === ($b['contractorCompanyId'] ?? null)
                    || ($a['locationGrid'] ?? null) !== ($b['locationGrid'] ?? null)
                    || ($a['inspectionWindow']['startDate'] ?? null) > ($b['inspectionWindow']['endDate'] ?? null)
                    || ($b['inspectionWindow']['startDate'] ?? null) > ($a['inspectionWindow']['endDate'] ?? null)) {
                    continue;
                }

                $pair = [$a, $b];
                usort($pair, static fn (array $first, array $second): int => strcmp(
                    (string) ($first['inspectionRef']['recordId'] ?? ''),
                    (string) ($second['inspectionRef']['recordId'] ?? ''),
                ));
                $overlaps[] = [
                    'locationGrid' => (string) $a['locationGrid'],
                    'inspections' => $pair,
                ];
            }
        }

        usort($overlaps, static function (array $first, array $second): int {
            $location = strcmp($first['locationGrid'], $second['locationGrid']);
            if ($location !== 0) {
                return $location;
            }

            $firstIds = array_map(static fn (array $item): string => (string) $item['inspectionRef']['recordId'], $first['inspections']);
            $secondIds = array_map(static fn (array $item): string => (string) $item['inspectionRef']['recordId'], $second['inspections']);

            return strcmp(implode(':', $firstIds), implode(':', $secondIds));
        });

        return $overlaps;
    }
}
