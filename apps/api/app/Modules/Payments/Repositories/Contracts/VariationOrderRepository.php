<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface VariationOrderRepository
{
    public function variationOrderForUpdate(string $id): ?object;

    public function versionForUpdate(string $variationOrderId, int $businessVersion): ?object;

    /** @return list<object> */
    public function versionsForVariationOrder(string $variationOrderId): array;

    public function decisionForVersionAndRoleForUpdate(string $variationOrderId, int $businessVersion, string $role): ?object;

    /** @return list<object> */
    public function decisionsForVersion(string $variationOrderId, int $businessVersion): array;

    /** @return list<object> */
    public function decisionsForVariationOrder(string $variationOrderId): array;

    /** @return list<object> */
    public function variationOrdersForContract(string $contractId, string $projectId): array;

    public function commandForUpdate(string $commandId): ?object;

    /** @param array<string,mixed> $variationOrder */
    public function createVariationOrder(array $variationOrder): void;

    /** @param array<string,mixed> $version */
    public function createVersion(array $version): void;

    /** @param array<string,mixed> $update */
    public function updateCurrentVersion(string $id, array $update): void;

    /** @param array<string,mixed> $decision */
    public function createDecision(array $decision): void;

    /** @param array<string,mixed> $command */
    public function createCommand(array $command): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $event */
    public function appendOutboxMessage(array $event): void;
}
