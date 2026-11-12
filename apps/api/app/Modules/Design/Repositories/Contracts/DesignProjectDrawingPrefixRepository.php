<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignProjectDrawingPrefixRepository
{
    public function lockProject(string $projectId): void;

    /** @return array<string, mixed>|null */
    public function findForProject(string $projectId): ?array;

    /** @return array<string, mixed>|null */
    public function findForProjectForUpdate(string $projectId): ?array;

    /** @return array<string, mixed>|null */
    public function findCommand(string $commandId): ?array;

    /**
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    public function create(array $attributes): array;

    /**
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    public function update(string $id, array $attributes): array;

    /** @param array<string, mixed> $receipt */
    public function saveCommand(array $receipt): void;

    /** @param array<string, mixed> $facts */
    public function recordChange(array $facts): void;
}
