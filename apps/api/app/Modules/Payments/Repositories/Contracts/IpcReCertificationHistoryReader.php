<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface IpcReCertificationHistoryReader
{
    /**
     * @return list<object{certification_id:string,certification_business_version:int,claim_id:string,target_business_version:int,contract_business_version:int,project_id:string,qs_decision_id:string,qs_decision_business_version:int,certified_quantity:string,clock_started_at:string}>
     */
    public function certificationsForContract(string $contractId, string $projectId, int $limit, int $offset): array;
}
