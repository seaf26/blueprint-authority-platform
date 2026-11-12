<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderPrequalificationRepository
{
    /** @return list<array<string,mixed>> */
    public function registeredTendersForCompany(string $companyId): array;

    /** @return list<array<string,mixed>> */
    public function publishedTendersForOwner(string $ownerCompanyId): array;

    /** @return array<string,mixed>|null */
    public function submissionContext(string $tenderId, string $companyId): ?array;

    /** @return array<string,mixed>|null */
    public function evaluationContext(string $tenderId, string $ownerCompanyId): ?array;

    /** @return list<array<string,mixed>> */
    /**
     * @param  list<string>|null  $candidateAttemptIds
     * @return list<array<string,mixed>>
     */
    public function submittedAttemptsForEvaluation(string $tenderId, ?array $candidateAttemptIds = null): array;

    /** @return array{id:string,version:int,standard_document:mixed}|null */
    public function activeCriteriaStandardForEvaluation(string $projectId, string $workFieldId): ?array;

    /** @return list<array<string,mixed>> */
    public function attemptsForRegistration(string $registrationId): array;

    /** @return array<string,mixed>|null */
    public function submissionContextForUpdate(string $tenderId, string $companyId): ?array;

    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function attemptForCommandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function lateAttemptForCommandForUpdate(string $commandId): ?array;

    /** @return list<array<string,mixed>> */
    public function attemptsForRegistrationForUpdate(string $registrationId): array;

    /** @return array<string,mixed>|null */
    public function evaluationCommandContextForUpdate(string $tenderId, string $attemptId): ?array;

    /** @return array<string,mixed>|null */
    public function activeCriteriaStandardForUpdate(string $projectId, string $workFieldId, string $criteriaId, int $criteriaVersion): ?array;

    public function decisionExistsForAttempt(string $attemptId): bool;

    /** @return array<string,mixed>|null */
    public function decisionForCommandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function evaluationEventForDecisionForUpdate(string $decisionId, string $eventId): ?array;

    /** @param array<string,mixed> $facts
     * @param  list<array<string,mixed>>  $pins
     * @return array<string,mixed>
     */
    public function commitSubmission(array $facts, array $pins): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function recordLateSubmission(array $facts): array;

    /** @param array<string,mixed> $facts
     * @param  list<array<string,mixed>>  $evidenceRefs
     * @return array<string,mixed>
     */
    public function commitEvaluation(array $facts, array $evidenceRefs): array;
}
