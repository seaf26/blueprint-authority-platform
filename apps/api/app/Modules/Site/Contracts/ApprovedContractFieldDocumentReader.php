<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Site\DTOs\ApprovedContractFieldDocument;

interface ApprovedContractFieldDocumentReader
{
    /** @return list<ApprovedContractFieldDocument> */
    public function currentForContract(string $contractId, int $contractBusinessVersion): array;
}
