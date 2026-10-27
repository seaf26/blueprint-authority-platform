<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderOpeningRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function configurationForCommandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function latestConfigurationForUpdate(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function latestConfigurationForRead(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function memberForConfiguration(string $configurationId, string $accountId): ?array;

    /** @return array<string,mixed>|null */
    public function attendanceForCommandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function attendanceForMemberForUpdate(string $configurationId, string $accountId): ?array;

    /** @return list<array<string,mixed>> */
    public function membersForConfiguration(string $configurationId): array;

    /** @param array<string,mixed> $configuration
     * @param  list<array{customer_account_id:string,role_reference:string}>  $members
     * @return array<string,mixed>
     */
    public function appendConfiguration(array $configuration, array $members): array;

    /** @param array<string,mixed> $attendance
     * @return array<string,mixed>
     */
    public function recordAttendance(array $attendance): array;
}
