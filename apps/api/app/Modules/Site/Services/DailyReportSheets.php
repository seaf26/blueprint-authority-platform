<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\AccountSignatures;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteDailyReportRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Paper-form details of a daily report (owner request 2026-12-08, AMC "تقرير متابعة الأعمال"): weather choice,
 * temperature, humidity, activity / materials / staff / workers / equipment tables and notes. The report author saves
 * them while the report is unsaved or a draft; issuing the report locks them. Anyone who may read the report reads them.
 */
final readonly class DailyReportSheets
{
    public const WEATHER = ['very-good', 'good', 'moderate', 'rainy', 'unworkable'];

    public const MAX_ROWS = 40;

    /** @var array<string,array<string,array{0:string,1:int}>> table => column => [type, max] */
    public const TABLES = [
        'activities' => ['activity' => ['text', 300], 'location' => ['text', 160], 'hours' => ['text', 20]],
        'materials' => ['material' => ['text', 200], 'quantity' => ['text', 60], 'notes' => ['text', 300]],
        'staff' => ['role' => ['text', 120], 'count' => ['count', 0]],
        'workers' => ['trade' => ['text', 120], 'count' => ['count', 0], 'notes' => ['text', 300]],
        'equipment' => ['name' => ['text', 160], 'count' => ['count', 0], 'location' => ['text', 160], 'notes' => ['text', 300]],
    ];

    /**
     * Columns a row may also carry (spec 346, output check): how much was done, in which unit, by how many crews, and
     * which item of the contractor's own rate library it was; and (spec 381) the code of the contract's BOQ item, so the
     * store can compare what was built with what was used. Older rows without them stay valid.
     *
     * @var array<string,array<string,array{0:string,1:int}>>
     */
    public const OPTIONAL_COLUMNS = [
        'activities' => ['quantityDone' => ['number', 0], 'unit' => ['text', 20], 'crews' => ['count', 0], 'rateItemId' => ['uuid', 0], 'itemCode' => ['text', 128]],
    ];

    /** @var list<string> */
    private const AUTHOR_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteDailyReportRepository $reports,
        private ReadScopedDailyProgressReport $readReport,
        private AccountSignatures $signatures,
    ) {}

    /**
     * Checks and tidies a sheet: every key present, known values only, blank rows dropped.
     *
     * @return array<string,mixed>|null
     */
    public static function normalize(mixed $input): ?array
    {
        $keys = ['weatherCondition', 'temperature', 'humidity', 'notes', ...array_keys(self::TABLES)];
        if (! is_array($input) || array_is_list($input) && $input !== []) {
            return null;
        }
        $given = array_keys($input);
        sort($given);
        $expected = $keys;
        sort($expected);
        if ($given !== $expected) {
            return null;
        }
        $weather = $input['weatherCondition'];
        if ($weather !== null && ! in_array($weather, self::WEATHER, true)) {
            return null;
        }
        $sheet = ['weatherCondition' => $weather];
        foreach (['temperature' => 20, 'humidity' => 20, 'notes' => 2000] as $key => $max) {
            $text = self::text($input[$key], $max);
            if ($text === false) {
                return null;
            }
            $sheet[$key] = $text;
        }
        foreach (self::TABLES as $table => $columns) {
            $rows = $input[$table];
            if (! is_array($rows) || ! array_is_list($rows) || count($rows) > self::MAX_ROWS) {
                return null;
            }
            $clean = [];
            foreach ($rows as $row) {
                if (! is_array($row) || array_is_list($row) && $row !== []) {
                    return null;
                }
                $optional = self::OPTIONAL_COLUMNS[$table] ?? [];
                $extra = array_diff(array_keys($row), array_keys($columns));
                if (array_diff(array_keys($columns), array_keys($row)) !== [] || array_diff($extra, array_keys($optional)) !== []) {
                    return null;
                }
                $cleanRow = [];
                $blank = true;
                foreach ($columns + array_intersect_key($optional, $row) as $column => [$type, $max]) {
                    if ($type === 'count') {
                        $value = $row[$column];
                        if ($value !== null && (! is_int($value) || $value < 0 || $value > 100000)) {
                            return null;
                        }
                    } elseif ($type === 'number') {
                        $value = $row[$column];
                        if ($value !== null && (! (is_int($value) || is_float($value)) || $value < 0 || $value > 1_000_000_000)) {
                            return null;
                        }
                        $value = $value === null ? null : round((float) $value, 3);
                    } elseif ($type === 'uuid') {
                        $value = $row[$column];
                        if ($value !== null && (! is_string($value)
                            || preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $value) !== 1)) {
                            return null;
                        }
                    } else {
                        $value = self::text($row[$column], $max);
                        if ($value === false) {
                            return null;
                        }
                    }
                    $blank = $blank && ($value === null);
                    $cleanRow[$column] = $value;
                }
                if (! $blank) {
                    $clean[] = $cleanRow;
                }
            }
            $sheet[$table] = $clean;
        }

        return $sheet;
    }

    /**
     * @param  array<string,mixed>  $sheet  already normalized
     * @return array{status:'saved',result:array<string,mixed>}|array{status:'denied'|'inaccessible'|'locked'|'conflict'|'unknownItem'}
     */
    public function save(User $user, string $contractId, string $reportId, array $sheet, int $expectedVersion): array
    {
        return DB::transaction(function () use ($user, $contractId, $reportId, $sheet, $expectedVersion): array {
            $account = $this->authority->customerAccountFor($user);
            if ($account === null) {
                return ['status' => 'denied'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                || $contract->awardedCompanyId !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->access->allows(new ScopedAccessRequest(
                $account->id, 'site.daily-report.submit', ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None, now(), self::AUTHOR_ROLES, phase: 'Execution', recordState: 'draft',
            ))) {
                return ['status' => 'denied'];
            }
            $report = $this->reports->reportForUpdate($reportId);
            if ($report !== null) {
                if ($report->contract_id !== $contract->id || $report->author_customer_account_id !== $account->id
                    || $report->author_company_id !== $account->company_id) {
                    return ['status' => 'inaccessible'];
                }
                if ($report->state !== 'draft') {
                    return ['status' => 'locked'];
                }
            }
            $codes = array_values(array_unique(array_filter(array_column($sheet['activities'], 'itemCode'))));
            // Compared here and not in the database, which reads "d-02" and "D-02" as the same code.
            if ($codes !== [] && array_diff($codes, DB::table('contract_work_items')->where('contract_id', $contract->id)->whereIn('item_code', $codes)->pluck('item_code')->all()) !== []) {
                return ['status' => 'unknownItem'];
            }
            $row = DB::table('site_daily_report_sheets')->where('daily_report_id', $reportId)->lockForUpdate()->first();
            if ($row !== null && ($row->contract_id !== $contract->id || $row->author_customer_account_id !== $account->id)) {
                return ['status' => 'inaccessible'];
            }
            $current = $row === null ? 0 : (int) $row->record_version;
            if ($current !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $now = now();
            $values = ['content' => json_encode($sheet, JSON_THROW_ON_ERROR), 'record_version' => $current + 1, 'updated_at' => $now];
            if ($row === null) {
                DB::table('site_daily_report_sheets')->insert($values + [
                    'daily_report_id' => $reportId, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                    'author_customer_account_id' => $account->id, 'author_company_id' => $account->company_id, 'created_at' => $now,
                ]);
            } else {
                DB::table('site_daily_report_sheets')->where('daily_report_id', $reportId)->update($values);
            }

            return ['status' => 'saved', 'result' => ['reportId' => $reportId, 'recordVersion' => $current + 1, 'sheet' => $sheet]];
        });
    }

    /**
     * The report as its reader may see it, with its paper-form details and its running number on the contract.
     *
     * @return array{status:'ready',data:array<string,mixed>}|array{status:'inaccessible'}
     */
    public function read(User $user, string $projectId, string $contractId, string $reportId): array
    {
        $report = $this->readReport->read($user, $projectId, $contractId, $reportId);
        if ($report['status'] !== 'ready' || ! isset($report['data'])) {
            return ['status' => 'inaccessible'];
        }
        $row = DB::table('site_daily_report_sheets')->where('daily_report_id', $reportId)->where('contract_id', $contractId)->first();
        $sheet = $row === null ? null : self::normalize(json_decode((string) $row->content, true));

        return ['status' => 'ready', 'data' => [
            'report' => $report['data'],
            'sheet' => $sheet,
            'sheetVersion' => $row === null ? 0 : (int) $row->record_version,
            'reportNumber' => $this->reportNumber($contractId, $reportId),
            'issuedBy' => $this->issuedBy($reportId),
        ]];
    }

    /**
     * Who issued the report, for the contractor's signature line (owner request 2026-12-09); null while a draft.
     *
     * @return array{name:string,company:string,signature:string|null,submittedAt:string|null}|null
     */
    private function issuedBy(string $reportId): ?array
    {
        $row = DB::table('site_daily_reports')->where('id', $reportId)
            ->first(['author_customer_account_id', 'author_company_id', 'state', 'submitted_at']);
        if ($row === null || $row->state === 'draft') {
            return null;
        }
        $accountId = (string) $row->author_customer_account_id;
        $images = $this->signatures->imagesFor([$accountId]);

        return [
            'name' => (string) (DB::table('customer_accounts')->where('id', $accountId)->value('label') ?? ''),
            'company' => (string) (DB::table('companies')->where('id', $row->author_company_id)->value('label') ?? ''),
            'signature' => $images[$accountId] ?? null,
            'submittedAt' => $row->submitted_at === null ? null : Carbon::parse((string) $row->submitted_at)->toISOString(),
        ];
    }

    /** Issued reports are numbered 1, 2, 3… per contract by report date; a correction keeps its original's number. */
    private function reportNumber(string $contractId, string $reportId): ?int
    {
        $report = DB::table('site_daily_reports')->where('id', $reportId)->first(['id', 'root_report_id', 'state']);
        if ($report === null || $report->state !== 'issued') {
            return null;
        }
        $root = DB::table('site_daily_reports')->where('id', $report->root_report_id ?? $report->id)->first(['id', 'report_date', 'submitted_at']);
        if ($root === null) {
            return null;
        }

        return 1 + DB::table('site_daily_reports')->where('contract_id', $contractId)->where('state', 'issued')->whereNull('root_report_id')
            ->where(function ($query) use ($root): void {
                $query->where('report_date', '<', $root->report_date)
                    ->orWhere(function ($same) use ($root): void {
                        $same->where('report_date', $root->report_date)->where(function ($earlier) use ($root): void {
                            $earlier->where('submitted_at', '<', $root->submitted_at)
                                ->orWhere(fn ($tie) => $tie->where('submitted_at', $root->submitted_at)->where('id', '<', $root->id));
                        });
                    });
            })->count();
    }

    private static function text(mixed $value, int $max): string|null|false
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || mb_strlen($value) > $max || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value) === 1) {
            return false;
        }
        $value = trim($value);

        return $value === '' ? null : $value;
    }
}
