<?php

namespace App\Modules\Site\Repositories\Contracts;

/** Site-owned verification of exact manual NCR deadline source records. */
interface ManualNcrDeadlineSourceReader
{
    /**
     * @param array{
     *     project_id:string,
     *     company_id:string,
     *     contract_id:string,
     *     ncr_record_id:string,
     *     ncr_business_version:int,
     *     deadline_record_type:string,
     *     deadline_record_id:string,
     *     deadline_business_version:int,
     *     contract_business_version:int,
     *     severity:string,
     *     original_deadline_at:\Illuminate\Support\Carbon,
     *     effective_deadline_at:\Illuminate\Support\Carbon,
     *     overdue_detected_at:\Illuminate\Support\Carbon
     * } $source
     */
    public function matchesManualNcrDeadlineSource(array $source): bool;
}
