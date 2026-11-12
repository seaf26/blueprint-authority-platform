<?php

namespace App\Modules\Contracts\Repositories\Contracts;

interface ContractSiteHandoverRepository
{
    /** @return array<string,mixed>|null */
    public function contract(string $contractId): ?array;

    /** @return array<string,mixed>|null */
    public function contractForUpdate(string $contractId): ?array;

    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function handoverForUpdate(string $contractId, string $handoverId): ?array;

    /** @return array<string,mixed>|null */
    public function currentHandover(string $contractId): ?array;

    /** @return list<string> */
    public function signatureRoles(string $handoverRevisionId): array;

    public function hasEligibleCurrentAttachment(string $revisionId, string $contractId, string $projectId, string $handoverId, int $businessVersion): bool;

    /** @return list<array{role_id:string,actor_customer_account_id:string,recorded_at:string}> */
    public function signatures(string $handoverRevisionId): array;

    /** @return list<array{file_version_id:string,filename:string,media_type:string,uploader_customer_account_id:string,recorded_at:string}> */
    public function attachments(string $handoverRevisionId): array;

    /** @return array{project_id:string,uploader_company_id:string}|null */
    /** @return array{project_id:string,uploader_company_id:string,uploaded_by_customer_account_id:string}|null */
    public function currentAttachment(string $revisionId, string $contractId, string $handoverId, int $businessVersion, string $fileVersionId): ?array;

    /** @param array<string,mixed> $context */
    public function recordAttachmentDeliveryStarted(string $deliveryId, string $fileVersionId, array $context): void;

    /** @param array<string,mixed> $context */
    public function recordAttachmentDeliveryCompleted(string $deliveryId, string $fileVersionId, array $context, int $bytesSent): void;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function createHandover(array $facts): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function createRevision(array $facts): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function recordSignature(array $facts): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function recordAttachment(array $facts): array;
}
