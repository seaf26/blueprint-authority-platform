<?php

namespace App\Modules\Accounting;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Part 1 of spec 370: starting the books, the accounts list, the Director's limit and projects outside the app. */
final readonly class AccountingSetup
{
    /** Cost lines of a project, in the order they are shown. The head office is a line of its own and belongs to no project. */
    public const PROJECT_LINES = ['materials', 'labour', 'equipment', 'subcontractors', 'site'];

    public const OFFICE_LINE = 'office';

    /** key => [group, cost line, English, Arabic]. The company renames them and writes its own codes. */
    private const STARTING_LIST = [
        'bank' => ['own', null, 'Bank', 'البنك'],
        'petty' => ['own', null, 'Site petty cash', 'العهدة النقدية بالموقع'],
        'client' => ['own', null, 'Due from clients', 'مستحق من العملاء'],
        'retention' => ['own', null, 'Retention held by clients', 'محتجز لدى العملاء'],
        'client-unsettled' => ['own', null, 'Certificate amounts not settled', 'مبالغ مستخلصات لم تُسوَّ'],
        'client-deductions' => ['own', null, 'Deductions taken by clients', 'استقطاعات خصمها العملاء'],
        'vat-in' => ['own', null, 'VAT on purchases', 'ضريبة القيمة المضافة على المشتريات'],
        'suppliers' => ['owe', null, 'Owed to suppliers', 'مستحق للموردين'],
        'wages' => ['owe', null, 'Wages owed', 'أجور مستحقة'],
        'advance' => ['owe', null, 'Advances from clients', 'دفعات مقدمة من العملاء'],
        'vat-out' => ['owe', null, 'VAT on certificates', 'ضريبة القيمة المضافة على المستخلصات'],
        'deductions-due' => ['owe', null, 'Deductions to hand over', 'استقطاعات مطلوب توريدها'],
        'income' => ['income', null, 'Contract income', 'إيرادات العقود'],
        'cost-materials' => ['cost', 'materials', 'Materials', 'مواد'],
        'cost-labour' => ['cost', 'labour', 'Labour', 'عمالة'],
        'cost-equipment' => ['cost', 'equipment', 'Equipment', 'معدات'],
        'cost-subcontractors' => ['cost', 'subcontractors', 'Subcontractors', 'مقاولو الباطن'],
        'cost-site' => ['cost', 'site', 'Site expenses', 'مصروفات الموقع'],
        'cost-office' => ['cost', self::OFFICE_LINE, 'Head office costs', 'مصروفات المركز الرئيسي'],
    ];

    /** Added when a company starts matching its bank (spec 384). */
    private const BANK_LIST = [
        'bank-charges' => ['cost', self::OFFICE_LINE, 'Bank charges', 'مصروفات بنكية'],
        'bank-interest' => ['income', null, 'Bank interest', 'فوائد بنكية'],
        'bank-other' => ['own', null, 'Bank amounts to sort out', 'مبالغ بنكية تحت المراجعة'],
    ];

    public function __construct(private AccountingDesk $desk) {}

    /** Called inside a command, which holds the lock. New accounts need the Director's approval, like any change to the list. */
    public function addBankAccounts(AccountingViewer $viewer, object $settings): void
    {
        $has = DB::table('accounting_accounts')->where('company_id', $viewer->companyId)->whereIn('account_key', array_keys(self::BANK_LIST))->pluck('account_key')->all();
        $order = (int) DB::table('accounting_accounts')->where('company_id', $viewer->companyId)->max('sort_order');
        $rows = [];
        foreach (array_diff_key(self::BANK_LIST, array_flip($has)) as $key => [$group, $line, $en, $ar]) {
            $rows[] = ['id' => (string) Str::uuid(), 'company_id' => $viewer->companyId, 'account_key' => $key, 'group_name' => $group, 'cost_line' => $line,
                'name_en' => $en, 'name_ar' => $ar, 'sort_order' => $order += 10, 'created_at' => now(), 'updated_at' => now()];
        }
        if ($rows === []) {
            return;
        }
        DB::table('accounting_accounts')->insert($rows);
        DB::table('accounting_settings')->where('company_id', $viewer->companyId)->update([
            'list_approved_at' => null, 'list_approved_by' => null, 'list_changed_by' => $viewer->accountId, 'list_version' => (int) $settings->list_version + 1, 'updated_at' => now(),
        ]);
    }

    /** @return array<string,mixed> */
    public function start(User $user, mixed $input): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $viewer->isAccountant) {
            return ['status' => 'denied'];
        }
        $date = AccountingInput::has($input, ['startDate']) ? AccountingInput::pastDate($input['startDate']) : null;
        if ($date === null || $date < CarbonImmutable::parse(AccountingInput::today())->subYear()->toDateString()) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($viewer, $date): array {
            $now = now();
            $started = DB::table('accounting_settings')->insertOrIgnore([
                'company_id' => $viewer->companyId, 'start_date' => $date, 'list_changed_by' => $viewer->accountId, 'created_at' => $now, 'updated_at' => $now,
            ]);
            if ($started !== 1) {
                return ['status' => 'wrongState'];
            }
            $order = 0;
            $rows = [];
            foreach (self::STARTING_LIST as $key => [$group, $line, $en, $ar]) {
                $rows[] = ['id' => (string) Str::uuid(), 'company_id' => $viewer->companyId, 'account_key' => $key, 'group_name' => $group, 'cost_line' => $line,
                    'name_en' => $en, 'name_ar' => $ar, 'sort_order' => $order += 10, 'created_at' => $now, 'updated_at' => $now];
            }
            DB::table('accounting_accounts')->insert($rows);
            $this->desk->record($viewer, 'settings', $viewer->companyId, 'started');

            return AccountingDesk::saved($viewer->companyId, 1);
        });
    }

    /** @return array<string,mixed> */
    public function saveAccount(User $user, ?string $accountId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($accountId, $input): array {
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['nameAr', 'nameEn', 'code', 'costLine', 'active', 'recordVersion']) || ! is_bool($input['active']) || ! is_int($input['recordVersion'])) {
                return ['status' => 'invalid'];
            }
            $nameAr = AccountingInput::text($input['nameAr'], 160);
            $nameEn = AccountingInput::text($input['nameEn'], 160);
            $code = AccountingInput::text($input['code'], 40);
            // One language is enough; the other then shows the same words.
            $nameAr = $nameAr ?? $nameEn;
            $nameEn = $nameEn ?? $nameAr;
            if (! is_string($nameAr) || ! is_string($nameEn) || $code === false) {
                return ['status' => 'invalid'];
            }
            $row = $accountId === null ? null : DB::table('accounting_accounts')->where('id', $accountId)->where('company_id', $viewer->companyId)->first();
            if ($accountId !== null && $row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) ($row->record_version ?? 0) !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            $line = $row === null ? $input['costLine'] : $row->cost_line;
            if ($input['costLine'] !== $line || ($row === null && ! in_array($line, [...self::PROJECT_LINES, self::OFFICE_LINE], true))
                || (! $input['active'] && ($row === null || $row->account_key !== null))) {
                return ['status' => 'invalid'];
            }
            $id = $accountId ?? (string) Str::uuid();
            $values = ['name_ar' => $nameAr, 'name_en' => $nameEn, 'code' => $code, 'is_active' => $input['active'], 'record_version' => $input['recordVersion'] + 1, 'updated_at' => now()];
            $row === null
                ? DB::table('accounting_accounts')->insert($values + ['id' => $id, 'company_id' => $viewer->companyId, 'group_name' => 'cost', 'cost_line' => $line,
                    'sort_order' => 1 + (int) DB::table('accounting_accounts')->where('company_id', $viewer->companyId)->where('cost_line', $line)->max('sort_order'), 'created_at' => now()])
                : DB::table('accounting_accounts')->where('id', $id)->update($values);
            DB::table('accounting_settings')->where('company_id', $viewer->companyId)->update([
                'list_approved_at' => null, 'list_approved_by' => null, 'list_changed_by' => $viewer->accountId, 'list_version' => (int) $settings->list_version + 1, 'updated_at' => now(),
            ]);
            $this->desk->record($viewer, 'account', $id, $row === null ? 'added' : 'changed');

            return AccountingDesk::saved($id, $input['recordVersion'] + 1);
        });
    }

    /** @return array<string,mixed> */
    public function approveList(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($input): array {
            if (! $viewer->isDirector()) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['listVersion'])) {
                return ['status' => 'invalid'];
            }
            if ($input['listVersion'] !== (int) $settings->list_version) {
                return ['status' => 'conflict'];
            }
            if ($settings->list_changed_by === $viewer->accountId) {
                return ['status' => 'ownRecord'];
            }
            if ($settings->list_approved_at !== null) {
                return ['status' => 'wrongState'];
            }
            DB::table('accounting_settings')->where('company_id', $viewer->companyId)->update(['list_approved_at' => now(), 'list_approved_by' => $viewer->accountId, 'updated_at' => now()]);
            $this->desk->record($viewer, 'settings', $viewer->companyId, 'list-approved');

            return AccountingDesk::saved($viewer->companyId, (int) $settings->list_version);
        });
    }

    /** @return array<string,mixed> */
    public function setLimit(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer, object $settings) use ($input): array {
            if (! $viewer->isDirector()) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['directorLimitMinor', 'recordVersion'])
                || ($input['directorLimitMinor'] !== null && ! AccountingInput::minor($input['directorLimitMinor'], 1))) {
                return ['status' => 'invalid'];
            }
            if ($input['recordVersion'] !== (int) $settings->record_version) {
                return ['status' => 'conflict'];
            }
            DB::table('accounting_settings')->where('company_id', $viewer->companyId)->update([
                'director_limit_minor' => $input['directorLimitMinor'], 'record_version' => $input['recordVersion'] + 1, 'updated_at' => now(),
            ]);
            $this->desk->record($viewer, 'settings', $viewer->companyId, 'limit-changed');

            return AccountingDesk::saved($viewer->companyId, $input['recordVersion'] + 1);
        });
    }

    /** @return array<string,mixed> */
    public function saveOutsideProject(User $user, ?string $projectId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($projectId, $input): array {
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            if (! AccountingInput::has($input, ['name', 'clientName', 'contractValueMinor', 'active', 'recordVersion']) || ! is_bool($input['active']) || ! is_int($input['recordVersion'])) {
                return ['status' => 'invalid'];
            }
            $name = AccountingInput::text($input['name'], 160);
            $client = AccountingInput::text($input['clientName'], 160);
            if (! is_string($name) || ! is_string($client) || ($input['contractValueMinor'] !== null && ! AccountingInput::minor($input['contractValueMinor'], 1))) {
                return ['status' => 'invalid'];
            }
            $row = $projectId === null ? null : DB::table('accounting_outside_projects')->where('id', $projectId)->where('company_id', $viewer->companyId)->first();
            if ($projectId !== null && $row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) ($row->record_version ?? 0) !== $input['recordVersion']) {
                return ['status' => 'conflict'];
            }
            $id = $projectId ?? (string) Str::uuid();
            $values = ['name' => $name, 'client_name' => $client, 'contract_value_minor' => $input['contractValueMinor'], 'is_active' => $input['active'],
                'record_version' => $input['recordVersion'] + 1, 'updated_at' => now()];
            $row === null
                ? DB::table('accounting_outside_projects')->insert($values + ['id' => $id, 'company_id' => $viewer->companyId, 'created_at' => now()])
                : DB::table('accounting_outside_projects')->where('id', $id)->update($values);
            $this->desk->record($viewer, 'project', $id, $row === null ? 'added' : 'changed');

            return AccountingDesk::saved($id, $input['recordVersion'] + 1);
        });
    }

    /** @return list<array<string,mixed>> */
    public function accounts(string $companyId): array
    {
        return DB::table('accounting_accounts')->where('company_id', $companyId)->orderBy('sort_order')->get()->map(static fn (object $row): array => [
            'id' => (string) $row->id, 'key' => $row->account_key, 'group' => $row->group_name, 'costLine' => $row->cost_line, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en,
            'code' => $row->code, 'active' => (bool) $row->is_active, 'recordVersion' => (int) $row->record_version,
        ])->values()->all();
    }
}
