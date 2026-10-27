<?php

namespace App\Modules\Design\Repositories\Contracts;

use Illuminate\Support\Collection;
use stdClass;

interface DesignProjectDisciplineRepository
{
    /** @return array<string, mixed>|null */
    public function findForUpdate(string $projectId, string $discipline): ?array;

    /** @return array<string, mixed>|null */
    public function findCommandReceipt(string $commandId): ?array;

    /** @return Collection<int, stdClass> */
    public function listForProject(string $projectId): Collection;

    /** @param array<string, mixed> $attributes
     * @return array<string, mixed>
     */
    public function create(array $attributes): array;

    /** @param array<string, mixed> $attributes
     * @return array<string, mixed>
     */
    public function update(string $id, array $attributes): array;

    public function assignLead(string $projectId, string $customerAccountId, string $discipline): void;

    public function deactivateLead(string $projectId, string $customerAccountId, string $discipline): void;

    /** @param array<string, mixed> $receipt */
    public function saveCommandReceipt(array $receipt): void;

    /** @param array{action: string, actorId: string, companyId: string, projectId: string, recordId: string, commandId: string, metadata: array<string, mixed>, result: array<string, mixed>} $eventFacts */
    public function recordChange(array $eventFacts): void;
}
