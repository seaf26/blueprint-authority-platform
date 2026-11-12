<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface IpcPaymentStatusHistoryReader
{
    /**
     * @return list<object{instruction_id:string,instruction_business_version:int,claim_id:string,claim_business_version:int,qs_decision_id:string,qs_decision_business_version:int,re_certification_id:string,re_certification_business_version:int,issued_at:string}>
     */
    public function ownerInstructionHistoryForContract(string $contractId, string $projectId): array;
}
