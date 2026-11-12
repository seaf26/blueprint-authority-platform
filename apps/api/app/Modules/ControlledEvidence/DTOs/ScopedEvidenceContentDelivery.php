<?php

namespace App\Modules\ControlledEvidence\DTOs;

/** Internal exact-file stream; storage identifiers never leave ControlledEvidence. */
final readonly class ScopedEvidenceContentDelivery
{
    /** @param resource $stream
     * @param  array{project_id:string,contract_id:?string,owning_record_type:string,owning_record_id:string,business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string}  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public int $expectedBytes,
        public array $auditContext,
    ) {}
}
