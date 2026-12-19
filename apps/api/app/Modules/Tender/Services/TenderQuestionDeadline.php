<?php

namespace App\Modules\Tender\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** When a tender stops taking questions: the latest extension, else the published deadline. Null = never opened. */
final class TenderQuestionDeadline
{
    public static function current(string $tenderId): ?Carbon
    {
        $value = DB::table('tender_clarification_deadline_versions')->where('tender_package_id', $tenderId)->max('deadline_at')
            ?? DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->value('clarification_deadline');

        return $value === null ? null : Carbon::parse($value);
    }
}
