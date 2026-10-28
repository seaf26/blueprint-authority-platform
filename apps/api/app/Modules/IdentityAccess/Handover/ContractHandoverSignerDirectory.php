<?php

namespace App\Modules\IdentityAccess\Handover;

interface ContractHandoverSignerDirectory
{
    /** @return list<array{account_id:string,label:string}> */
    public function eligibleOwnerProjectManagers(string $ownerCompanyId, string $projectId, string $contractId): array;

    /** @return list<array{account_id:string,label:string}> */
    public function eligibleContractorSiteManagers(string $contractorCompanyId, string $projectId, string $contractId): array;
}
