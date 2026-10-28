<?php

namespace App\Modules\Site\Repositories\Contracts;

interface SiteRfiAttachmentAuditRepository
{
    /** @param array{project_id:string,contract_id:string,rfi_id:string,owning_record_type:string,owning_record_id:string,business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context */
    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void;

    /** @param array{project_id:string,contract_id:string,rfi_id:string,owning_record_type:string,owning_record_id:string,business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context */
    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void;
}
