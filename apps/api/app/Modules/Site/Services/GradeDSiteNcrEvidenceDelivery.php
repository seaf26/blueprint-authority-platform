<?php

namespace App\Modules\Site\Services;

/** A private stream bound to one exact Grade D response evidence version. */
final readonly class GradeDSiteNcrEvidenceDelivery
{
    /**
     * @param  resource  $stream
     * @param  array{ncrId:string,projectId:string,contractId:string,ownerRecordId:string,businessVersion:int,actorId:string,companyId:string,userId:int}  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public array $auditContext,
    ) {}
}
