<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignCommentRepository
{
    /** @return array<string, mixed>|null */
    public function revisionForProject(string $projectId, string $revisionId): ?array;

    /** @return list<array<string,mixed>> */
    public function correctionRevisionCandidatesForComment(
        string $projectId,
        string $drawingId,
        string $discipline,
        string $excludedRevisionId,
        string $uploaderActorId,
        string $uploaderCompanyId,
    ): array;

    public function assignedReviewerCanReviewRevision(string $projectId, string $revisionId, string $reviewerAccountId): bool;

    public function configuredLeadForDiscipline(string $projectId, string $discipline): ?string;

    /** @return array{fingerprint:string,result:array<string,mixed>}|null */
    public function command(string $commandId, string $projectId, string $actorAccountId): ?array;

    public function commandExists(string $commandId): bool;

    /** @return array<string, mixed>|null */
    public function findCommentForProject(string $projectId, string $commentId): ?array;

    /** @return array<string, mixed>|null */
    public function findCommentForUpdate(string $projectId, string $commentId): ?array;

    public function isLatestTransitionEvent(string $projectId, string $commentId, string $eventId): bool;

    /** @param list<string> $disciplines
     * @return list<array<string,mixed>>
     */
    public function listCandidatesForProject(string $projectId, array $disciplines, string $accountId, ?string $afterId, int $limit): array;

    /** @return array<string,mixed> */
    public function appendResponse(string $commentId, string $actorAccountId, string $text, string $correctingRevisionId): array;

    public function transitionState(string $commentId, int $expectedRecordVersion, string $state): bool;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed> Result including the newly appended history row.
     */
    public function recordTransition(array $facts): array;

    /** @param array<string, mixed> $attributes
     * @return array<string, mixed>
     */
    public function create(array $attributes): array;

    /** @param array<string, mixed> $facts */
    public function recordRaised(array $facts): void;
}
