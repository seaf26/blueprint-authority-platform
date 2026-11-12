<?php

namespace App\Modules\Tender\Repositories\Contracts;

use App\Modules\ControlledEvidence\Services\FileVersionMetadata;

interface TenderSealedBidRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function packageById(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function bidForCompanyForUpdate(string $tenderId, string $companyId): ?array;

    /** @return array<string,mixed>|null */
    public function draftForCompanyForUpdate(string $tenderId, string $companyId): ?array;

    /** @return array<string,mixed>|null */
    public function draftForCompany(string $tenderId, string $companyId): ?array;

    /** @return array<string,mixed>|null */
    public function bidForCompany(string $tenderId, string $companyId): ?array;

    /** @return array{bid_id:string,business_version:int,record_version:int,technical_file_version_id:string,financial_envelope_id:?string}|null */
    public function currentBidVersion(string $tenderId, string $companyId): ?array;

    /** @return array{deadline_at:string,business_version:int}|null */
    public function currentBidDeadlineVersion(string $tenderId): ?array;

    /** @return list<array<string,mixed>> */
    public function bidTeamMembers(string $bidId): array;

    /** @return array<string,array<string,mixed>> keyed by envelope */
    public function draftEvidence(string $draftId): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function createDraft(array $facts): array;

    /** @return array<string,array<string,mixed>> keyed by envelope */
    public function draftEvidenceForUpdate(string $draftId): array;

    /** @return array<string,mixed>|null */
    public function financialEnvelopeForDraft(string $draftId): ?array;

    public function financialEnvelopeIdForDraft(string $draftId): ?string;

    /** @return array<string,mixed>|null */
    public function financialEnvelopeForDraftForUpdate(string $draftId): ?array;

    /** @return array<string,mixed>|null */
    public function financialEnvelopeForDraftIdForUpdate(string $draftId, string $envelopeId): ?array;

    /** @return array<string,mixed>|null */
    public function financialEnvelopeByCommandForUpdate(string $commandId): ?array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function recordFinancialDraftEnvelope(array $facts): array;

    public function recordDraftEvidence(string $draftId, string $envelope, string $actorId, string $companyId, string $projectId, string $tenderId, string $commandId, FileVersionMetadata $metadata): void;

    public function recordDraftTeamMember(string $draftId, string $memberId, string $name, string $role, string $fileVersionId, string $commandId): void;

    /** @return array<string,mixed>|null */
    public function draftTeamMember(string $draftId, string $memberId): ?array;

    /** @return list<array<string,mixed>> */
    public function draftTeamMembers(string $draftId): array;

    /** @param list<string> $fileVersionIds
     * @return array<string,array<string,mixed>>
     */
    public function bidEvidenceForCompany(string $tenderId, string $projectId, string $companyId, array $fileVersionIds): array;

    /** @param array<string,mixed> $facts
     * @param  array{draft_id:string,technical_file_version_id:string,financial_envelope_id:string,pins:array<string,array<string,mixed>>}  $evidence
     * @return array<string,mixed>
     */
    public function record(array $facts, array $evidence): array;
}
