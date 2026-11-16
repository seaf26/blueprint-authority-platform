<?php

namespace App\Modules\Site\Repositories\Contracts;

interface SiteManualNcrRepository
{
    public function commandForUpdate(string $commandId): ?object;

    public function ncrForUpdate(string $ncrId): ?object;

    public function ncr(string $ncrId): ?object;

    public function latestResponse(string $ncrId): ?object;

    public function latestDeadlineRevision(string $ncrId): ?object;

    /** @return list<object> */
    public function deadlineRevisionsForNcr(string $ncrId): array;

    /** @return list<object> */
    public function responsesForNcr(string $ncrId): array;

    public function responseForNcr(string $responseId, string $ncrId): ?object;

    /** @return list<object> */
    public function decisionsForNcr(string $ncrId): array;

    public function responseExists(string $responseId): bool;

    public function decisionExists(string $decisionId): bool;

    public function deadlineRevisionExists(string $revisionId): bool;

    /** @return list<object> Contract NCR candidates after the descending-issued-at/ascending-ID keyset. */
    public function forContractAfter(string $contractId, ?string $afterIssuedAt, ?string $afterId, int $limit): array;

    public function hasForContract(string $contractId): bool;

    /** @param array<string,mixed> $ncr */
    public function createNcr(array $ncr): void;

    /** @param array<string,mixed> $response */
    public function createResponse(array $response): void;

    /** @param array<string,mixed> $decision */
    public function createDecision(array $decision): void;

    /** @param array<string,mixed> $revision */
    public function createDeadlineRevision(array $revision): void;

    public function advance(string $ncrId, int $expectedVersion, string $expectedState, string $state, string $at): bool;

    /** @param array<string,mixed> $command */
    public function createCommand(array $command): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
