<?php

namespace App\Modules\Site\Services;

/** Internal private-file stream and Site audit context for one exact NCR evidence version. */
final readonly class SiteManualNcrEvidenceDelivery
{
    /**
     * @param  resource  $stream
     * @param  array{ncrId:string,projectId:string,contractId:string,ownerRecordType:string,ownerRecordId:string,businessVersion:int,actorId:string,companyId:string,userId:int,evidenceKind:string}  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public array $auditContext,
    ) {}
}
