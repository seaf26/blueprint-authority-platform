<?php

namespace App\Modules\Contracts\Repositories\Contracts;

interface ContractCompletionRepository
{
    /** @return array<string,mixed>|null */
    public function contract(string $contractId): ?array;

    /** @return array<string,mixed>|null */
    public function contractForUpdate(string $contractId): ?array;

    /** @return array<string,mixed>|null */
    public function configuration(string $contractId): ?array;

    /** @return array<string,mixed>|null */
    public function configurationForUpdate(string $contractId): ?array;

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>
     */
    public function saveConfiguration(string $contractId, array $facts): array;

    /** @return array<string,mixed>|null */
    public function latestCertificate(string $contractId): ?array;

    /** @return array<string,mixed>|null */
    public function certificate(string $contractId, string $certificateId, int $version): ?array;

    /** @return array<string,mixed>|null */
    public function certificateForUpdate(string $contractId, string $certificateId): ?array;

    /** @return array<string,mixed>|null */
    public function certificateApproval(string $contractId, string $certificateId, int $version): ?array;

    /** @param array<string,mixed> $facts */
    public function createCertificate(array $facts): void;

    /** @param array<string,mixed> $facts */
    public function createCertificateApproval(array $facts): void;

    /** @return array{corrections:list<array<string,mixed>>,decisions:list<array<string,mixed>>,defects:list<array<string,mixed>>} */
    public function defectHistory(string $contractId): array;

    /** True only when the FileVersion is pinned to the current certificate or recorded defect history. */
    public function completionEvidenceIsPinned(string $contractId, string $fileVersionId): bool;

    /**
     * Append one immutable exact-file delivery audit event.
     *
     * @param  array<string, mixed>  $facts
     */
    public function recordEvidenceDelivery(array $facts): void;

    public function openDefectCount(string $contractId): int;

    /** @return array<string,mixed>|null */
    public function defectForUpdate(string $contractId, string $defectId): ?array;

    /** @param list<string> $fileVersionIds */
    public function evidenceIsScoped(string $contractId, array $fileVersionIds): bool;

    public function responsiblePartyIsScoped(string $contractId, string $companyId, string $ownerCompanyId, string $awardedCompanyId): bool;

    /** @param array<string,mixed> $facts */
    public function createDefect(array $facts): void;

    /** @param array<string,mixed> $facts */
    public function createCorrection(array $facts): void;

    /** @param array<string,mixed> $facts */
    public function createClosureDecision(array $facts): void;

    public function hasCorrection(string $contractId, string $defectId): bool;

    public function markDefectClosed(string $contractId, string $defectId): void;

    public function effectiveCertificateExists(string $contractId, string $certificateId, int $version): bool;

    /** @param array<string,mixed> $facts */
    public function createCommandReceipt(array $facts): void;

    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array;

    /** @param array<string,mixed> $facts */
    public function createAudit(array $facts): void;

    /** @param array<string,mixed> $facts */
    public function createOutboxMessage(array $facts): void;
}
