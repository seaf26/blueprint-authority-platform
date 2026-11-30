<?php

namespace App\Modules\Contracts\Repositories\Contracts;

use Illuminate\Support\Carbon;

/** Read-only Contracts-owned verification for exact milestone variance source facts. */
interface ReportedMilestoneVarianceSourceReader
{
    /**
     * @param array{
     *     contract_id:string,
     *     project_id:string,
     *     company_id:string,
     *     programme_record_id:string,
     *     programme_business_version:int,
     *     report_record_id:string,
     *     correction_of_report_id:?string,
     *     activity_id:string,
     *     milestone_ref:string,
     *     planned_end:string,
     *     reported_actual_end:string,
     *     week_ending:string,
     *     recorded_at:Carbon
     * } $source
     */
    public function matchesReportedMilestoneVariance(array $source, string $reportCausationId): bool;
}
