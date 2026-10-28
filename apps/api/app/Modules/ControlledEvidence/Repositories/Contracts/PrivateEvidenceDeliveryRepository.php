<?php

namespace App\Modules\ControlledEvidence\Repositories\Contracts;

interface PrivateEvidenceDeliveryRepository
{
    /** @return array{filename:string,media_type:string,object_version_id:string,checksum_sha256:string}|null */
    public function findOriginal(string $fileVersionId, string $projectId): ?array;

    /** @param array{project_id:string,tender_package_id:string,package_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context */
    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void;

    /** @param array{project_id:string,tender_package_id:string,package_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context */
    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void;
}
