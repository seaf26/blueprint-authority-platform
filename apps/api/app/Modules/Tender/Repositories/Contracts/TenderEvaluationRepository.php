<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderEvaluationRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function configurationForCommandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function latestConfigurationForUpdate(string $tenderId): ?array;

    /**
     * @param  array<string,mixed>  $configuration
     * @param  list<array<string,mixed>>  $criteria
     * @param  list<array<string,mixed>>  $committee
     * @param  list<array<string,mixed>>  $approvers
     * @return array<string,mixed>
     */
    public function appendConfiguration(array $configuration, array $criteria, array $committee, array $approvers): array;
}
