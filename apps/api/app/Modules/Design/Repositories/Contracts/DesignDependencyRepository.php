<?php

namespace App\Modules\Design\Repositories\Contracts;

use Illuminate\Support\Collection;
use stdClass;

interface DesignDependencyRepository
{
    /** @return array<string, mixed>|null */
    public function findCommandReceipt(string $commandId): ?array;

    /** @param array<string, mixed> $dependency
     * @return array<string, mixed>
     */
    public function create(array $dependency): array;

    /** @param array<string, mixed> $receipt */
    public function saveCommandReceipt(array $receipt): void;

    /** @return Collection<int, stdClass> */
    public function listForProject(string $projectId): Collection;

    /** @param array{actorId: string, companyId: string, projectId: string, commandId: string, record: array<string, mixed>} $facts */
    public function recordChange(array $facts): void;
}
