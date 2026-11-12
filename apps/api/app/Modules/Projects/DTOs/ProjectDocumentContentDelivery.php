<?php

namespace App\Modules\Projects\DTOs;

/** Internal exact-file stream; storage locators are never serialized. */
final readonly class ProjectDocumentContentDelivery
{
    /** @param resource $stream
     * @param  array{project_id:string,document_id:string,document_business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string}  $auditContext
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
