<?php

namespace App\Modules\Site\Services;

use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Carbon;

/** Computes Site's continuous-hour inspection clock without mutating its immutable original due time. */
final readonly class SiteInspectionDeadline
{
    public function __construct(private SiteInspectionRepository $inspections) {}

    /** @return array{originalDueAt:?Carbon,adjustedDueAt:?Carbon,verifiedOutageIds:list<string>} */
    public function forInspection(object $inspection): array
    {
        if ($inspection->due_at === null || $inspection->submitted_at === null) {
            return ['originalDueAt' => null, 'adjustedDueAt' => null, 'verifiedOutageIds' => []];
        }

        $submittedAt = Carbon::parse($inspection->submitted_at);
        $originalDueAt = Carbon::parse($inspection->due_at);
        if ($originalDueAt->lessThanOrEqualTo($submittedAt)) {
            return ['originalDueAt' => $originalDueAt, 'adjustedDueAt' => $originalDueAt, 'verifiedOutageIds' => []];
        }

        $windows = [];
        $adjustedDueAt = $originalDueAt->copy();
        foreach ($this->inspections->verifiedOutagesForContract($inspection->project_id, $inspection->contract_id, (int) $inspection->contract_business_version) as $outage) {
            $start = Carbon::parse($outage->started_at);
            $end = Carbon::parse($outage->ended_at);
            $effectiveStart = $start->greaterThan($submittedAt) ? $start : $submittedAt;
            if ($effectiveStart->lessThan($adjustedDueAt) && $end->greaterThan($effectiveStart)) {
                $windows[] = ['id' => $outage->id, 'start' => $effectiveStart, 'end' => $end];
                $adjustedDueAt = $originalDueAt->copy()->addSeconds($this->mergedSeconds($windows));
            }
        }

        return [
            'originalDueAt' => $originalDueAt,
            'adjustedDueAt' => $adjustedDueAt,
            'verifiedOutageIds' => array_column($windows, 'id'),
        ];
    }

    /** @param list<array{id:string,start:Carbon,end:Carbon}> $windows */
    private function mergedSeconds(array $windows): int
    {
        $seconds = 0;
        $mergedStart = null;
        $mergedEnd = null;
        foreach ($windows as $window) {
            if ($mergedStart === null) {
                $mergedStart = $window['start'];
                $mergedEnd = $window['end'];

                continue;
            }
            if ($window['start']->lessThanOrEqualTo($mergedEnd)) {
                if ($window['end']->greaterThan($mergedEnd)) {
                    $mergedEnd = $window['end'];
                }

                continue;
            }
            $seconds += $mergedStart->diffInSeconds($mergedEnd);
            $mergedStart = $window['start'];
            $mergedEnd = $window['end'];
        }
        if (isset($mergedStart, $mergedEnd)) {
            $seconds += $mergedStart->diffInSeconds($mergedEnd);
        }

        return $seconds;
    }
}
