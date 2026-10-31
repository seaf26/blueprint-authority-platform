<?php

namespace App\Modules\Site\Repositories\Contracts;

interface SiteTeamApprovalRepository
{
    /** @return list<object> */
    public function requestsForContract(string $contractId): array;

    /** @return list<array<string, mixed>> Current roster after approved additions and replacements. */
    public function currentTeamForContract(string $contractId, string $projectId, string $companyId): array;

    /** @return array<string, mixed>|null */
    public function currentTeamMemberForContract(string $contractId, string $projectId, string $companyId, string $memberId): ?array;

    public function hasPendingReplacementForMember(string $contractId, string $memberId): bool;

    public function requestForUpdate(string $changeId): ?object;

    public function teamChange(string $changeId): ?object;

    public function requestForCommand(string $commandId): ?object;

    public function reviewForCommand(string $commandId): ?object;

    public function currentReview(string $changeId): ?object;

    public function currentChangeForMember(string $contractId, string $memberId, int $teamVersion): ?object;

    /** @return array<string, mixed>|null */
    public function siteTeamCvEvidenceRef(string $fileVersionId, string $projectId, string $contractId, string $companyId, string $memberId, int $teamVersion, int $cvVersion): ?array;

    public function nextSiteTeamCvVersion(string $contractId, string $memberId): int;

    public function siteTeamCvVersionForCommand(string $commandId): ?int;

    /** @param array<string, mixed> $record */
    public function createSiteTeamCvVersion(array $record): void;

    public function commencementForCommand(string $commandId): ?object;

    /** @param array<string, mixed> $record */
    public function createRequest(array $record): void;

    /** @param array<string, mixed> $record */
    public function createReview(array $record): void;

    public function updateRequestState(string $changeId, string $state, int $recordVersion): bool;

    /** @param array<string, mixed> $record */
    public function createCommencement(array $record): void;

    /** @param array<string, mixed> $record */
    public function appendAudit(array $record): void;

    /** @param array<string, mixed> $record */
    public function appendOutbox(array $record): void;
}
