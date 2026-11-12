<?php

namespace App\Modules\Projects\Repositories\Contracts;

interface ProjectDocumentContentDeliveryRepository
{
    /** @param array{project_id:string,document_id:string,document_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context */
    public function recordStarted(string $deliveryId, string $fileVersionId, array $context): void;

    /** @param array{project_id:string,document_id:string,document_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string} $context */
    public function recordCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void;
}
