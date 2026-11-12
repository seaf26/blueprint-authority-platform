<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignProjectTransmittalReviewSlaRepository
{
    /** @return array<string,mixed>|null */
    public function findCommand(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function findForProjectForUpdate(string $projectId): ?array;

    /** @param array<string,mixed> $attributes
     * @return array<string,mixed>
     */
    public function create(array $attributes): array;

    /** @param array<string,mixed> $attributes
     * @return array<string,mixed>
     */
    public function update(string $projectId, array $attributes): array;

    /** @param array<string,mixed> $command */
    public function saveCommand(array $command): void;
}
