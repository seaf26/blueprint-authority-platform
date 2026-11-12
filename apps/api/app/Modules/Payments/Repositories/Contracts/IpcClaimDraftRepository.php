<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface IpcClaimDraftRepository
{
    /** @return list<object> */
    public function draftsForAccountAndContract(string $accountId, string $contractId): array;

    public function draftForWorkItemForUpdate(string $accountId, string $contractId, string $workItemId): ?object;

    public function draftVersionLines(string $draftId, int $businessVersion): ?string;

    public function draftVersionForUpdate(string $draftId, int $businessVersion): ?object;

    public function commandForUpdate(string $commandId): ?object;

    /** @param array<string,mixed> $draft */
    public function createDraft(array $draft): void;

    /** @param array<string,mixed> $draft */
    public function updateDraft(string $draftId, array $draft): void;

    /** @param array<string,mixed> $version */
    public function createVersion(array $version): void;

    /** @param array<string,mixed> $command */
    public function createCommand(array $command): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;
}
