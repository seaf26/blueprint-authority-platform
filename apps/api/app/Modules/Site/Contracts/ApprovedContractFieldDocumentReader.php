<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Site\DTOs\ApprovedContractFieldDocument;
use App\Modules\Site\DTOs\NotForSiteUseContractFieldDocument;

interface ApprovedContractFieldDocumentReader
{
    /** @return list<ApprovedContractFieldDocument> */
    public function currentForContract(string $contractId, int $contractBusinessVersion): array;

    /** @return list<NotForSiteUseContractFieldDocument> */
    public function notForSiteUseHistoryForContract(string $contractId, int $contractBusinessVersion): array;
}
