<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface IpcQsDecisionHistoryReader
{
    /**
     * @return list<object{decision_id:string,decision_business_version:int,decision_target_business_version:int,claim_id:string,claim_business_version:int,claim_contract_business_version:int,project_id:string,decided_at:string,certified_quantity:string,reduction_reason:?string,lines:list<object{line_id:string,work_item_id:string,accepted_quantity_id:string,accepted_quantity_business_version:int,accepted_quantity:string,submitted_quantity:string,certified_quantity:?string,line_reduction_reason:?string,unit:string}>}>
     */
    public function decisionsForContract(string $contractId, string $projectId, int $limit, int $offset): array;
}
