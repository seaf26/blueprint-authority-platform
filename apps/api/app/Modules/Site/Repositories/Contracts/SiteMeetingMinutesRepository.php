<?php

namespace App\Modules\Site\Repositories\Contracts;

interface SiteMeetingMinutesRepository
{
    public function minutes(string $minutesId): ?object;

    /** @return list<object> */
    public function summariesForContract(string $contractId): array;

    /** @return list<object> */
    public function openActionSummariesForContract(string $contractId, int $contractBusinessVersion): array;

    public function minutesForUpdate(string $minutesId): ?object;

    public function actionForUpdate(string $actionId): ?object;

    public function action(string $actionId): ?object;

    public function commandForUpdate(string $commandId): ?object;

    /** @return list<object> */
    public function actionsForMinutes(string $minutesId): array;

    /** @param array<string,mixed> $minutes */
    public function createMinutes(array $minutes): void;

    /** @param array<string,mixed> $action */
    public function createAction(array $action): void;

    /** @param array<string,mixed> $completion */
    public function createCompletion(array $completion): void;

    /** @param array<string,mixed> $command */
    public function createCommand(array $command): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
