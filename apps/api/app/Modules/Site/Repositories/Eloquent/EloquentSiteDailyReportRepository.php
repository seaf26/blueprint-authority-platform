<?php

namespace App\Modules\Site\Repositories\Eloquent;

use App\Modules\Site\Repositories\Contracts\SiteDailyReportRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class EloquentSiteDailyReportRepository implements SiteDailyReportRepository
{
    public function report(string $reportId): ?object
    {
        return DB::table('site_daily_reports')->where('id', $reportId)->first();
    }

    public function reportForUpdate(string $reportId): ?object
    {
        return DB::table('site_daily_reports')->where('id', $reportId)->lockForUpdate()->first();
    }

    public function latestVersionForUpdate(string $rootReportId): ?object
    {
        return DB::table('site_daily_reports')
            ->where(static function ($query) use ($rootReportId): void {
                $query->where('id', $rootReportId)->orWhere('root_report_id', $rootReportId);
            })
            ->orderByDesc('business_version')
            ->lockForUpdate()
            ->first();
    }

    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('site_daily_report_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function reportsForContract(string $contractId): array
    {
        return DB::table('site_daily_reports')
            ->where('contract_id', $contractId)
            ->orderByDesc('report_date')
            ->orderBy('root_report_id')
            ->orderBy('business_version')
            ->get()
            ->all();
    }

    public function draftsForContractAuthor(string $contractId, string $authorCustomerAccountId, string $authorCompanyId): array
    {
        return DB::table('site_daily_reports')
            ->where('contract_id', $contractId)
            ->where('author_customer_account_id', $authorCustomerAccountId)
            ->where('author_company_id', $authorCompanyId)
            ->where('state', 'draft')
            ->orderByDesc('report_date')
            ->orderByDesc('created_at')
            ->get()
            ->all();
    }

    public function createReport(array $report): void
    {
        DB::table('site_daily_reports')->insert($report);
    }

    public function updateDraft(object $report, array $values, Carbon $at): bool
    {
        return DB::table('site_daily_reports')
            ->where('id', $report->id)
            ->where('state', 'draft')
            ->where('record_version', $report->record_version)
            ->update([...$values, 'record_version' => ((int) $report->record_version) + 1, 'updated_at' => $at]) === 1;
    }

    public function createCommand(array $receipt): void
    {
        DB::table('site_daily_report_commands')->insert($receipt);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('site_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $message): void
    {
        DB::table('outbox_messages')->insert($message);
    }
}
