<?php

namespace App\Modules\Site\Repositories\Contracts;

interface SiteGradeDNcrRepository
{
    public function decision(string $decisionId): ?object;

    public function ncrForUpdate(string $ncrId): ?object;

    public function ncr(string $ncrId): ?object;

    public function ncrForDecision(string $decisionId): ?object;

    public function inspectionForNcr(string $ncrId): ?object;

    /** @return list<object> */
    public function openForContract(string $contractId, int $contractBusinessVersion): array;

    public function responseForUpdate(string $responseId): ?object;

    public function response(string $responseId): ?object;

    public function responseExists(string $responseId): bool;

    public function latestResponse(string $ncrId): ?object;

    /** @return list<object> Immutable responses in business-version order. */
    public function responsesForNcr(string $ncrId): array;

    public function responseForNcr(string $responseId, string $ncrId): ?object;

    public function latestDecision(string $ncrId): ?object;

    public function ncrDecision(string $decisionId): ?object;

    /** @return list<object> Immutable decisions in business-version order. */
    public function decisionsForNcr(string $ncrId): array;

    public function acceptedGradeARedoForNcr(string $ncrId, ?string $inspectionId, string $contractId, int $contractBusinessVersion): ?object;

    public function decisionForUpdate(string $decisionId): ?object;

    /** @param array<string,mixed> $decision */
    public function createDecision(array $decision): void;

    public function commandForUpdate(string $commandId): ?object;

    /** @param array<string,mixed> $response */
    public function createResponse(array $response): void;

    /** @param array<string,mixed> $command */
    public function createCommand(array $command): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
