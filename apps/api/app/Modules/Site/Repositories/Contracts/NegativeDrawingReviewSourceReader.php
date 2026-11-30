<?php

namespace App\Modules\Site\Repositories\Contracts;

use Illuminate\Support\Carbon;

/** Site-owned verification of exact third-and-later negative review source facts. */
interface NegativeDrawingReviewSourceReader
{
    /**
     * @param array{
     *     project_id:string,
     *     company_id:string,
     *     contract_id:string,
     *     review_record_id:string,
     *     review_business_version:int,
     *     drawing_record_id:string,
     *     drawing_business_version:int,
     *     series_id:string,
     *     series_revision:int,
     *     contract_business_version:int,
     *     rejection_number:int,
     *     decision:string,
     *     reason:string,
     *     decided_at:Carbon
     * } $source
     */
    public function matchesNegativeDrawingReviewSource(array $source, string $reviewCommandId): bool;
}
