<?php

namespace App\Modules\Contracts\Repositories\Eloquent;

use App\Modules\Contracts\Repositories\Contracts\ReportedMilestoneVarianceSourceReader;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentReportedMilestoneVarianceSourceReader implements ReportedMilestoneVarianceSourceReader
{
    public function matchesReportedMilestoneVariance(array $source, string $reportCausationId): bool
    {
        $contractExists = DB::table('contracts')
            ->where('id', $source['contract_id'])
            ->where('project_id', $source['project_id'])
            ->where('awarded_company_id', $source['company_id'])
            ->exists();
        if (! $contractExists) {
            return false;
        }

        $programme = DB::table('contract_programme_revisions')
            ->where('programme_id', $source['programme_record_id'])
            ->where('business_version', $source['programme_business_version'])
            ->where('contract_id', $source['contract_id'])
            ->where('project_id', $source['project_id'])
            ->where('awarded_company_id', $source['company_id'])
            ->first(['activities']);
        if ($programme === null) {
            return false;
        }

        $report = DB::table('contract_weekly_progress_reports')
            ->where('id', $source['report_record_id'])
            ->where('event_id', $reportCausationId)
            ->where('contract_id', $source['contract_id'])
            ->where('project_id', $source['project_id'])
            ->where('awarded_company_id', $source['company_id'])
            ->where('baseline_programme_id', $source['programme_record_id'])
            ->where('baseline_business_version', $source['programme_business_version'])
            ->where('week_ending', $source['week_ending'])
            ->where('correction_of_report_id', $source['correction_of_report_id'])
            ->first(['actuals', 'recorded_at']);
        if ($report === null
            || ! Carbon::parse($report->recorded_at)->startOfSecond()->equalTo($source['recorded_at']->copy()->startOfSecond())) {
            return false;
        }

        $activities = json_decode($programme->activities, true);
        $actuals = json_decode($report->actuals, true);
        if (! is_array($activities) || ! array_is_list($activities) || ! is_array($actuals) || ! array_is_list($actuals)) {
            return false;
        }

        $baseline = null;
        foreach ($activities as $activity) {
            if (is_array($activity) && ($activity['activity_id'] ?? null) === $source['activity_id']) {
                $baseline = $activity;
                break;
            }
        }
        $actual = null;
        foreach ($actuals as $row) {
            if (is_array($row) && ($row['activity_id'] ?? null) === $source['activity_id']) {
                $actual = $row;
                break;
            }
        }

        return is_array($baseline)
            && ($baseline['milestone_ref'] ?? null) === $source['milestone_ref']
            && ($baseline['planned_end'] ?? null) === $source['planned_end']
            && is_array($actual)
            && ($actual['actual_end'] ?? null) === $source['reported_actual_end'];
    }
}
