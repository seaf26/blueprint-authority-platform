<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignConceptApprovalRepository
{
    public function lockProject(string $projectId): void;

    /** @return array<string,mixed>|null */
    public function findSubmission(string $projectId, string $submissionId): ?array;

    /** @return array<string,mixed>|null */
    public function findSubmissionByCommand(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function latestSubmissionForProjectForUpdate(string $projectId): ?array;

    /** @return array<string,mixed>|null */
    public function findDecisionForSubmission(string $submissionId): ?array;

    /** @return array<string,mixed>|null */
    public function findDecisionByCommand(string $commandId): ?array;

    /** @return list<array<string,mixed>> */
    public function history(string $projectId, int $limit = 100): array;

    /**
     * @param  array<string, mixed>  $submission
     * @return array<string, mixed>
     */
    public function createSubmission(array $submission): array;

    /**
     * @param  array<string, mixed>  $decision
     * @return array<string, mixed>
     */
    public function createDecision(array $decision): array;

    /** @return array<string,mixed>|null */
    public function latestApprovedForProjectForUpdate(string $projectId): ?array;

    /** @param array<string,mixed> $link */
    public function linkIssue(array $link): void;

    /** @param array<string,mixed> $link */
    public function linkDrawingSubmission(array $link): void;

    /** @param array<string,mixed> $audit */
    public function recordDeliveryAudit(array $audit): void;

    /** @param array<string,mixed> $facts */
    public function recordChange(array $facts): string;
}
