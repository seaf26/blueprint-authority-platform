<?php

namespace App\Modules\Tender\Repositories\Contracts;

use App\Modules\Tender\DTOs\IssuedTenderPenaltyRulesProvenance;

interface IssuedTenderDocumentsRepository
{
    /** @return array<string,mixed>|null */
    public function contextForCompany(string $tenderId, string $companyId): ?array;

    /** @return list<array<string,mixed>> */
    public function issuedVersions(string $tenderId): array;

    /** Published internal source for one exact issued penalty-rules FileVersion, or null when it is not authoritative. */
    public function findIssuedPenaltyRules(string $tenderPackageId): ?IssuedTenderPenaltyRulesProvenance;

    /** @return list<array<string,mixed>> */
    public function designFreezes(string $tenderId): array;

    /** @return list<array<string,mixed>> */
    public function attemptEvidence(string $attemptId): array;

    public function revisionCode(string $projectId, string $revisionId): ?string;
}
