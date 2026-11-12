<?php

namespace App\Modules\ControlledEvidence\Services;

/** Internal stream result. Storage identifiers remain inside ControlledEvidence. */
final readonly class PrivateEvidenceDelivery
{
    /** @param resource $stream
     * @param  array{project_id:string,tender_package_id:string,package_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string}  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public string $mediaType,
        public mixed $stream,
        public int $expectedBytes,
        public array $auditContext,
    ) {}
}
