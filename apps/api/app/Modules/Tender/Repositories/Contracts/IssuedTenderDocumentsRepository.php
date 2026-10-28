<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface IssuedTenderDocumentsRepository
{
    /** @return array<string,mixed>|null */
    public function contextForCompany(string $tenderId, string $companyId): ?array;

    /** @return list<array<string,mixed>> */
    public function issuedVersions(string $tenderId): array;

    /** @return list<array<string,mixed>> */
    public function designFreezes(string $tenderId): array;

    /** @return list<array<string,mixed>> */
    public function attemptEvidence(string $attemptId): array;

    public function revisionCode(string $projectId, string $revisionId): ?string;
}
