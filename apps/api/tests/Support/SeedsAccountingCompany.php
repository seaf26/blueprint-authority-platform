<?php

namespace Tests\Support;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;

/** Spec 370: a contractor with two contracts of one owner, its people, and another contractor with an Accountant of its own. */
trait SeedsAccountingCompany
{
    use SeedsCompanyOperationalSubscription;
    use WatchesAccountingWrites;

    /** @var array<string,User> */
    private array $users = [];

    private static function uid(int $number): string
    {
        return sprintf('e9000000-0000-4000-8000-%012d', $number);
    }

    /** @return array<string,array{0:int,1:int,2:?string,3:string}> person => [account, company, role, place] */
    private static function people(): array
    {
        return [
            'accountant' => [11, 2, 'contractor-accountant', 'company'], 'accountant2' => [12, 2, 'contractor-accountant', 'company'],
            'director' => [13, 2, 'contractor-director', 'contract1'], 'director2' => [14, 2, 'contractor-director', 'contract2'],
            'manager' => [15, 2, 'contractor-contracts-manager', 'tender1'], 'siteManager' => [16, 2, 'contractor-site-manager', 'contract1'],
            'siteEngineer' => [17, 2, 'contractor-site-engineer', 'contract1'], 'admin' => [18, 2, null, ''], 'plain' => [19, 2, null, ''],
            'owner' => [20, 1, 'owner-project-manager', 'contract1'], 'ownerFinance' => [21, 1, 'owner-finance', 'contract1'], 'engineer' => [22, 3, 'execution-resident-engineer', 'contract1'],
            'rival' => [23, 4, 'contractor-accountant', 'company'], 'consultantWithRole' => [24, 3, 'contractor-accountant', 'company'],
        ];
    }

    private function seedAccounting(): void
    {
        Carbon::setTestNow('2026-12-23T09:00:00Z');
        foreach ([[1, 'Synthetic Owner', 'Client'], [2, 'Synthetic Contractor', 'Contractor'], [3, 'Synthetic Consultant', 'Consultant'], [4, 'Synthetic Rival', 'Contractor']] as [$id, $label, $type]) {
            Company::query()->create(['id' => self::uid($id), 'label' => $label, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        foreach (self::people() as $key => [$account, $company, $role, $place]) {
            CustomerAccount::query()->create(['id' => self::uid($account), 'company_id' => self::uid($company), 'label' => "Synthetic {$key}", 'status' => 'active', 'record_version' => 1]);
            $this->users[$key] = User::factory()->create();
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::uid($account), 'user_id' => $this->users[$key]->id]);
            if ($role !== null) {
                $this->giveRole($key, $role, $place);
            }
        }
        DB::table('customer_accounts')->where('id', self::uid(18))->update(['company_capabilities' => json_encode(['COMPANY_ADMINISTRATOR'])]);
        foreach ([1 => 20, 2 => 11, 3 => 22, 4 => 23] as $company => $account) {
            $this->seedCompanyOperationalSubscription(self::uid($company), self::uid($account));
        }
        Project::query()->create(['id' => self::uid(30), 'label' => 'Synthetic Tower', 'owner_company_id' => self::uid(1), 'creator_customer_user_id' => $this->users['owner']->id, 'status' => 'active',
            'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:accounting:v1']]);
        foreach ([1, 2] as $contract) {
            DB::table('contracts')->insert(['id' => self::uid(30 + $contract), 'project_id' => self::uid(30), 'owner_company_id' => self::uid(1), 'awarded_company_id' => self::uid(2),
                'tender_package_id' => self::uid(40 + $contract), 'tender_business_version' => 1,
                'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => self::uid(45), 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => self::uid(46),
                'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'required_handover_ref' => null, 'currency' => 'EGP', 'retention_basis_points' => 1000,
                'payment_period_days' => 30, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
            // 1,000 units at EGP 40,000: a contract of EGP 40,000,000.
            DB::table('contract_work_items')->insert(['id' => self::uid(50 + $contract), 'project_id' => self::uid(30), 'contract_id' => self::uid(30 + $contract), 'contract_business_version' => 1,
                'source_file_version_id' => self::uid(47), 'source_locator' => 'row:1', 'item_code' => 'A-1', 'description' => 'Concrete', 'discipline' => 'structural', 'unit' => 'm3',
                'contracted_quantity' => 1000, 'unit_rate_minor' => 4_000_000, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    private function giveRole(string $key, string $role, string $place): string
    {
        [$account, $company] = self::people()[$key];
        $id = (string) Str::uuid();
        $number = (int) substr($place, -1);
        $kind = rtrim($place, '12');
        ScopedAccessGrant::query()->create(['id' => $id, 'customer_account_id' => self::uid($account), 'company_id' => self::uid($company), 'role_id' => $role,
            'permission_ids' => [$role === 'contractor-accountant' ? 'accounting.books.keep' : 'contract.read'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], 'scope_kind' => $kind,
            'scope_company_id' => $kind === 'company' ? self::uid($company) : null, 'scope_project_id' => $kind === 'company' ? null : self::uid(30),
            'scope_tender_id' => $kind === 'tender' ? self::uid(40 + $number) : null, 'scope_contract_id' => $kind === 'contract' ? self::uid(30 + $number) : null,
            'effective_from' => '2026-12-01 00:00:00', 'effective_until' => '2028-12-31 00:00:00', 'grantor_customer_account_id' => self::uid($account), 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null]);

        return $id;
    }

    private function as(string $key): self
    {
        Passport::actingAs($this->users[$key]);

        return $this;
    }

    /** @param  array<string,mixed>  $body */
    private function send(string $who, string $path, array $body = [], string $method = 'POST'): TestResponse
    {
        return $this->watched(fn (): TestResponse => $this->as($who)->json($method, '/api/v1/company/accounting'.$path, $body));
    }

    private function read(string $who, string $path = ''): TestResponse
    {
        return $this->watched(fn (): TestResponse => $this->as($who)->getJson('/api/v1/company/accounting'.$path));
    }

    private function startBooks(): void
    {
        $this->send('accountant', '/commands:start', ['startDate' => '2026-11-01'])->assertOk();
    }

    /** Writes a code on every account and has the Director approve the list. */
    private function finishList(): void
    {
        DB::table('accounting_accounts')->where('company_id', self::uid(2))->get()->each(function (object $row): void {
            DB::table('accounting_accounts')->where('id', $row->id)->update(['code' => 'C'.$row->sort_order]);
        });
        $this->send('director', '/accounts/commands:approve', ['listVersion' => $this->read('director')->json('data.settings.listVersion')])->assertOk();
    }

    private function account(string $key): string
    {
        return (string) DB::table('accounting_accounts')->where('company_id', self::uid(2))->where('account_key', $key)->value('id');
    }

    /** @param  array<string,mixed>  $changes  @return array<string,mixed> */
    private function bill(array $changes = []): array
    {
        return $changes + ['id' => (string) Str::uuid(), 'kind' => 'supplier', 'placeId' => self::uid(31), 'supplierName' => 'Delta Concrete', 'taxNumber' => null, 'billNumber' => '2211',
            'billDate' => '2026-11-20', 'dueDate' => '2026-12-20', 'lines' => [['accountId' => $this->account('cost-materials'), 'description' => 'Ready-mix concrete', 'amountMinor' => 60_000_000]],
            'vatMinor' => 6_000_000, 'deductionMinor' => 1_200_000, 'asOrdered' => true, 'hasArrived' => true, 'checkNote' => null, 'recordVersion' => 0];
    }

    /** @param  array<string,mixed>  $changes */
    private function waitingBill(array $changes = []): string
    {
        $bill = $this->bill($changes);
        $this->send('accountant', '/bills', $bill)->assertOk();
        if ($bill['kind'] === 'supplier') {
            $this->paper('accountant', 'bill', $bill['id'])->assertOk();
        }
        $this->step('accountant', $bill['id'], 'send', 1)->assertOk();

        return $bill['id'];
    }

    private function step(string $who, string $billId, string $step, int $version, ?string $reason = null): TestResponse
    {
        return $this->send($who, "/bills/{$billId}/commands:{$step}", ['recordVersion' => $version, 'reason' => $reason]);
    }

    private function paper(string $who, string $kind, string $id, string $name = 'paper.jpg'): TestResponse
    {
        return $this->watched(fn (): TestResponse => $this->as($who)->post("/api/v1/company/accounting/papers/{$kind}/{$id}", ['file' => UploadedFile::fake()->image($name, 20, 20)], ['Accept' => 'application/json']));
    }

    /** A certificate the owner approved in the app: quantity of work, approved amount, and what was received of it. */
    private function certificate(int $number, string $certifiedQuantity, int $approvedMinor, ?int $receivedMinor = null, int $contract = 1, string $approvedAt = '2026-12-05 10:00:00'): string
    {
        $id = self::uid(1000 * $number);
        $part = static fn (int $one): string => self::uid(1000 * $number + $one);
        $times = ['created_at' => $approvedAt, 'updated_at' => $approvedAt];
        DB::table('payment_ipc_claims')->insert(['id' => $id, 'project_id' => self::uid(30), 'contract_id' => self::uid(30 + $contract), 'contract_business_version' => 1, 'contractor_company_id' => self::uid(2),
            'submitted_by_customer_account_id' => self::uid(16), 'state' => 'submitted', 'submitted_at' => $approvedAt] + $times);
        DB::table('payment_ipc_claim_lines')->insert(['id' => $part(1), 'claim_id' => $id, 'site_accepted_quantity_id' => $part(2), 'site_quantity_business_version' => 1, 'site_grade_decision_id' => $part(3),
            'site_grade' => 'A', 'site_inspection_request_id' => $part(4), 'contract_work_item_id' => self::uid(50 + $contract), 'contract_business_version' => 1, 'accepted_quantity' => 500,
            'claimed_quantity' => 500, 'unit' => 'm3', 'evidence_refs' => '[]'] + $times);
        DB::table('payment_ipc_claim_qs_decisions')->insert(['id' => $part(5), 'claim_id' => $id, 'contract_id' => self::uid(30 + $contract), 'target_business_version' => 1, 'target_concurrency_version' => 1,
            'certified_quantity' => $certifiedQuantity, 'qs_customer_account_id' => self::uid(22), 'decided_at' => $approvedAt] + $times);
        DB::table('payment_ipc_claim_qs_line_decisions')->insert(['id' => $part(6), 'decision_id' => $part(5), 'claim_id' => $id, 'claim_line_id' => $part(1), 'target_business_version' => 1,
            'claimed_quantity' => 500, 'certified_quantity' => $certifiedQuantity, 'evidence_refs' => '[]', 'qs_customer_account_id' => self::uid(22), 'decided_at' => $approvedAt] + $times);
        DB::table('payment_ipc_claim_re_certifications')->insert(['id' => $part(7), 'claim_id' => $id, 'qs_decision_id' => $part(5), 'contract_id' => self::uid(30 + $contract), 'target_business_version' => 1,
            'target_concurrency_version' => 1, 're_customer_account_id' => self::uid(22), 'clock_started_at' => $approvedAt] + $times);
        DB::table('payment_ipc_claim_owner_instructions')->insert(['id' => $part(8), 'claim_id' => $id, 'qs_decision_id' => $part(5), 're_certification_id' => $part(7), 'contract_id' => self::uid(30 + $contract),
            'target_business_version' => 1, 'target_concurrency_version' => 1, 'owner_customer_account_id' => self::uid(20), 'owner_role_id' => 'owner-ceo', 'issued_at' => $approvedAt] + $times);
        DB::table('payment_ipc_claim_approved_payables')->insert(['id' => $part(9), 'instruction_id' => $part(8), 'claim_id' => $id, 'claim_business_version' => 1, 'amount_minor' => $approvedMinor,
            'currency' => 'EGP', 'evidence_file_version_id' => $part(10), 'owner_customer_account_id' => self::uid(20), 'approved_at' => $approvedAt] + $times);
        if ($receivedMinor !== null) {
            DB::table('payment_ipc_claim_installments')->insert(['id' => $part(11), 'claim_id' => $id, 'instruction_id' => $part(8), 'claim_business_version' => 1, 'verified_transfer_id' => $part(12),
                'transfer_reference' => 'TR-'.$number, 'amount_minor' => $receivedMinor, 'currency' => 'EGP', 'transferred_at' => '2026-12-10 10:00:00', 'evidence_file_version_ids' => '[]',
                'verifying_customer_account_id' => self::uid(21), 'verifying_role_id' => 'owner-finance', 'event_id' => $part(13), 'verified_at' => '2026-12-10 10:00:00'] + $times);
            DB::table('payment_ipc_claim_receipts')->insert(['id' => $part(14), 'installment_id' => $part(11), 'claim_id' => $id, 'receipt_customer_account_id' => self::uid(13),
                'receipt_role_id' => 'contractor-director', 'command_id' => 'receipt-'.$number, 'event_id' => $part(15), 'received_at' => '2026-12-11 10:00:00'] + $times);
        }

        return $id;
    }

    /** @return array<string,int> account key => debit less credit */
    private function balances(string $company = ''): array
    {
        return DB::table('accounting_entry_lines as line')->join('accounting_accounts as account', 'account.id', '=', 'line.account_id')->where('line.company_id', $company === '' ? self::uid(2) : $company)
            ->groupBy('account.account_key')->selectRaw('account.account_key, CAST(SUM(line.debit_minor) AS SIGNED) - CAST(SUM(line.credit_minor) AS SIGNED) as total')->pluck('total', 'account_key')
            ->map(static fn (mixed $total): int => (int) $total)->filter()->all();
    }

    private function assertEveryEntryBalances(): void
    {
        $entries = DB::table('accounting_entry_lines')->groupBy('entry_id')->selectRaw('SUM(debit_minor) as debit, SUM(credit_minor) as credit')->get();
        $this->assertNotEmpty($entries);
        foreach ($entries as $entry) {
            $this->assertSame((int) $entry->debit, (int) $entry->credit);
        }
    }
}
