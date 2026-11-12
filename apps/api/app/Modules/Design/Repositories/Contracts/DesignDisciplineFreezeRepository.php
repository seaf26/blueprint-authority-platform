<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignDisciplineFreezeRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $projectId, string $discipline): ?array;

    public function isFrozenForUpdate(string $projectId, string $discipline): bool;

    /** @return array{fingerprint:string,actor_id:string,result:array<string,mixed>}|null */
    public function command(string $commandId): ?array;

    /** @return array{id:string,freeze_business_version:int,frozen_by_customer_account_id:string}|null */
    public function freezeForPackageVersion(string $projectId, string $packageId, int $freezeBusinessVersion, bool $forUpdate = false): ?array;

    /** @return array{blockers:list<array<string,mixed>>,snapshot:list<array<string,mixed>>} */
    public function freezeConditions(string $projectId, string $discipline): array;

    /** @return array{ready:bool,missing:list<string>,blockers:list<array{discipline:string,reasons:list<array<string,mixed>>}>,freezeRefs:list<array<string,mixed>>,packages:list<array<string,mixed>>} */
    public function readiness(string $projectId): array;

    /**
     * Re-read the authoritative Design gate while the discipline package and
     * matching freeze rows are locked by the caller's transaction.
     *
     * @return array{ready:bool,missing:list<string>,blockers:list<array{discipline:string,reasons:list<array<string,mixed>>}>,freezeRefs:list<array<string,mixed>>,packages:list<array<string,mixed>>}
     */
    public function readinessForTenderPublication(string $projectId): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function commitFreeze(array $facts): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function commitUnfreeze(array $facts): array;
}
