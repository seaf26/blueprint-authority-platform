<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderPackageRepository
{
    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function projectForUpdate(string $projectId): ?array;

    public function activeWorkFieldForUpdate(string $workFieldId): bool;

    /** @return list<array{id:string,code:string,label:string}> */
    public function activeWorkFields(): array;

    /** @param list<string> $fileVersionIds
     * @return array<string,array<string,mixed>> keyed by FileVersion ID
     */
    public function controlledFileVersionsForUpdate(string $projectId, array $fileVersionIds): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function issue(array $facts): array;
}
