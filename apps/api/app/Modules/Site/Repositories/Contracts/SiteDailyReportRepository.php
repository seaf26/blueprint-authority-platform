<?php

namespace App\Modules\Site\Repositories\Contracts;

use Illuminate\Support\Carbon;

interface SiteDailyReportRepository
{
    public function report(string $reportId): ?object;

    public function reportForUpdate(string $reportId): ?object;

    public function latestVersionForUpdate(string $rootReportId): ?object;

    public function commandForUpdate(string $commandId): ?object;

    /** @return list<object> */
    public function reportsForContract(string $contractId): array;

    /** @return list<object> */
    public function draftsForContractAuthor(string $contractId, string $authorCustomerAccountId, string $authorCompanyId): array;

    /** @param array<string,mixed> $report */
    public function createReport(array $report): void;

    /** @param array<string,mixed> $values */
    public function updateDraft(object $report, array $values, Carbon $at): bool;

    /** @param array<string,mixed> $receipt */
    public function createCommand(array $receipt): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
