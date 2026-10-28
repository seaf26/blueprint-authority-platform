<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderSetupRepository
{
    /** @return array<string,mixed>|null */
    public function commandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function workFieldForUpdate(string $workFieldId): ?array;

    /** @return array<string,mixed>|null */
    public function projectForUpdate(string $projectId): ?array;

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>
     */
    public function createWorkField(array $facts): array;

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>|null
     */
    public function updateWorkField(string $workFieldId, array $facts): ?array;

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>|null
     */
    public function createCriteriaVersion(string $projectId, string $workFieldId, array $facts): ?array;

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>|null
     */
    public function activateCriteriaVersion(string $projectId, string $workFieldId, string $criteriaId, int $criteriaVersion, array $facts): ?array;

    /** @return list<array{id:string,code:string,label:string,active:bool}> */
    public function setupWorkFields(): array;

    /** @return array{project_id:string,work_field_id:string,versions:list<array{id:string,version:int,standard_document:array<string,mixed>,active:bool}>,active_version:array{criteria_id:string,criteria_version:int}|null} */
    public function criteriaVersionsForPair(string $projectId, string $workFieldId): array;
}
