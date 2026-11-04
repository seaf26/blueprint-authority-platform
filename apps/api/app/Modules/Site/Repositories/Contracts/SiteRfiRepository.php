<?php

namespace App\Modules\Site\Repositories\Contracts;

use Illuminate\Support\Carbon;

interface SiteRfiRepository
{
    public function commandForUpdate(string $commandId): ?object;

    public function rfiForUpdate(string $rfiId): ?object;

    /** @return list<object> */
    public function submittedForContract(string $projectId, string $contractId): array;

    /** @return list<object> */
    public function routedForContract(string $projectId, string $contractId): array;

    /** @return list<object> */
    public function forSubmitterInContract(string $projectId, string $contractId, string $customerAccountId): array;

    public function rfi(string $rfiId): ?object;

    /** @return list<object> */
    public function routes(string $rfiId): array;

    public function answer(string $rfiId): ?object;

    public function answerForSubmitterInContract(string $answerId, int $answerBusinessVersion, string $projectId, string $contractId, int $contractBusinessVersion, string $customerAccountId): ?object;

    public function submittedInspectionForAnswer(string $answerId, int $answerBusinessVersion, string $projectId, string $contractId, string $customerAccountId): ?object;

    public function contractorDrawing(string $drawingId): ?object;

    /** @param array<string,mixed> $route */
    public function createRoute(array $route): void;

    public function markRfiState(object $rfi, string $state, int $businessVersion, Carbon $at): bool;

    /** @param array<string,mixed> $answer */
    public function createAnswer(array $answer): void;

    /** @param array<string,mixed> $rfi */
    public function createRfi(array $rfi): void;

    /** @param array<string,mixed> $command */
    public function createCommand(array $command): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
