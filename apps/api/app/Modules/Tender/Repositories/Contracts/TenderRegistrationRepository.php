<?php

namespace App\Modules\Tender\Repositories\Contracts;

use App\Modules\ControlledEvidence\Services\FileVersionMetadata;

interface TenderRegistrationRepository
{
    /** @return list<array<string,mixed>> */
    public function publishedOpportunitiesForCompany(string $companyId): array;

    /** @return array<string,mixed>|null */
    public function tenderForUpdate(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function registrationForCompanyForUpdate(string $tenderId, string $companyId): ?array;

    /** @return array<string,mixed>|null */
    public function registrationEventForUpdate(string $registrationId, string $eventId): ?array;

    /** @return array<string,mixed>|null */
    public function registrationUploadContext(string $tenderId, string $registrationId): ?array;

    public function recordEvidenceUpload(
        string $tenderId,
        string $registrationId,
        string $projectId,
        string $companyId,
        string $actorId,
        string $roleReference,
        string $commandId,
        FileVersionMetadata $metadata,
    ): void;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function register(array $facts): array;
}
