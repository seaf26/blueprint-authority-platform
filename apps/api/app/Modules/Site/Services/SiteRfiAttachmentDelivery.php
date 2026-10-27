<?php

namespace App\Modules\Site\Services;

/** Internal exact-version stream; private storage identifiers never leave the API. */
final readonly class SiteRfiAttachmentDelivery
{
    /** @param resource $stream
     * @param  array{project_id:string,contract_id:string,rfi_id:string,owning_record_type:string,owning_record_id:string,business_version:int,actor_user_id:int,actor_customer_account_id:string,company_id:string}  $auditContext
     */
    public function __construct(public string $deliveryId, public string $fileVersionId, public string $filename, public mixed $stream, public array $auditContext) {}
}
