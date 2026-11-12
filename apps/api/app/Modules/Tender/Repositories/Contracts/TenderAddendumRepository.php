<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderAddendumRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function package(string $tenderId): ?array;

    public function bidDeadline(string $tenderId): ?string;

    /** @return list<array<string,mixed>> */
    public function pendingScopeChangeClarifications(string $tenderId): array;

    /** @return array<string,mixed>|null */
    public function clarificationForUpdate(string $clarificationId, string $tenderId): ?array;

    /** @return array<string,mixed>|null */
    public function responseForUpdate(string $clarificationId, int $responseVersion): ?array;

    /** @return array<string,mixed>|null */
    public function addendumByCommandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function acknowledgementByCommandForUpdate(string $commandId): ?array;

    /** @return array<string,mixed>|null */
    public function acknowledgementForCompany(string $addendumId, string $companyId): ?array;

    /** @return list<array{id:string,number:int}> */
    public function unacknowledgedRecipientAddenda(string $tenderId, string $companyId): array;

    /** @return list<int> */
    public function unacknowledgedRecipientAddendumNumbers(string $tenderId, string $companyId): array;

    public function hasUnacknowledgedRecipientAddenda(string $tenderId, string $companyId): bool;

    public function responseAlreadyIssued(string $clarificationId, int $responseVersion): bool;

    /** @return array<string,mixed>|null */
    public function addendumForNumberForUpdate(string $tenderId, int $number): ?array;

    /** @return array<string,mixed>|null */
    public function addendumForRecipientNumberForUpdate(string $tenderId, int $number, string $companyId): ?array;

    public function addendumIsSuperseded(string $addendumId): bool;

    public function nextNumberForUpdate(string $tenderId): int;

    /** @param array<string,mixed> $facts
     * @param  list<array<string,mixed>>  $fileVersions
     * @return array<string,mixed>
     */
    public function issue(array $facts, array $fileVersions): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function acknowledge(array $facts): array;

    /** @return list<array<string,mixed>> */
    public function publishedAddenda(string $tenderId): array;

    /** @return list<array<string,mixed>> */
    public function publishedAddendaForCompany(string $tenderId, string $companyId): array;

    /** @return list<array<string,mixed>> */
    public function addendumFileVersions(string $addendumId): array;
}
