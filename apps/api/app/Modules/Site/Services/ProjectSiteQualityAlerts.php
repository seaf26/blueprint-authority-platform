<?php

namespace App\Modules\Site\Services;

/** Deterministic read-only alerts built only from the already authorized report rows. */
final class ProjectSiteQualityAlerts
{
    /** @param list<array{ref:array{recordType:string,recordId:string,businessVersion:int},grade:?string,slaOutcome:string}> $inspections
     *  @return list<array<string,mixed>>
     */
    public static function fromInspections(array $inspections): array
    {
        $alerts = [];
        $overdueRefs = [];
        foreach ($inspections as $inspection) {
            if ($inspection['grade'] === 'D') {
                $alerts[] = ['code' => 'grade-d', 'sourceRefs' => [$inspection['ref']]];
            }
            if ($inspection['slaOutcome'] === 'overdue') {
                $overdueRefs[] = $inspection['ref'];
            }
        }

        $periodCount = count($inspections);
        if ($periodCount > 0 && count($overdueRefs) * 10 > $periodCount) {
            $alerts[] = [
                'code' => 'consultant-sla-overdue-ratio',
                'overdueCount' => count($overdueRefs),
                'inspectionCount' => $periodCount,
                'thresholdPercent' => 10,
                'sourceRefs' => $overdueRefs,
            ];
        }

        return $alerts;
    }
}
