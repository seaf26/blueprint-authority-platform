<?php

namespace App\Modules\Site\Services;

/** Internal private stream for one completed meeting action's exact evidence version. */
final readonly class SiteMeetingActionEvidenceDelivery
{
    /** @param resource $stream
     * @param  array{meetingMinutesId:string,projectId:string,contractId:string,ownerRecordId:string,businessVersion:int,actorId:string,companyId:string,userId:int}  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public array $auditContext,
    ) {}
}
