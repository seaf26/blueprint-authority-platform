<?php

namespace Tests\Feature\IdentityAccess;

use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\PendingCommand;
use Tests\TestCase;

class TenderSetupBootstrapTest extends TestCase
{
    use RefreshDatabase;

    private const PLATFORM_COMPANY_ID = 'c1000000-0000-0000-0000-000000000001';

    private const PLATFORM_ACCOUNT_ID = 'c2000000-0000-0000-0000-000000000001';

    private const NON_PLATFORM_COMPANY_ID = 'c1000000-0000-0000-0000-000000000002';

    private const NON_PLATFORM_ACCOUNT_ID = 'c2000000-0000-0000-0000-000000000002';

    private const APPROVAL_REFERENCE = 'OWNER-APPROVAL-2026-10-28-BOOTSTRAP';

    private const REASON = 'One-time owner-authorized Tender setup authority bootstrap.';

    private const EFFECTIVE_UNTIL = '2027-10-28T00:00:00+00:00';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-28 12:00:00+00:00');

        Company::query()->create(['id' => self::PLATFORM_COMPANY_ID, 'label' => 'Synthetic Platform', 'company_types' => ['Platform'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::PLATFORM_ACCOUNT_ID, 'company_id' => self::PLATFORM_COMPANY_ID, 'label' => 'Synthetic named Platform operator', 'status' => 'active', 'record_version' => 1]);

        Company::query()->create(['id' => self::NON_PLATFORM_COMPANY_ID, 'label' => 'Synthetic Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::NON_PLATFORM_ACCOUNT_ID, 'company_id' => self::NON_PLATFORM_COMPANY_ID, 'label' => 'Synthetic ineligible operator', 'status' => 'active', 'record_version' => 1]);
    }

    public function test_bootstrap_issues_exactly_one_audited_platform_tender_setup_grant(): void
    {
        // Removing the one-time state lock, exact authority tuple, or transactional audit/outbox writes must fail this test.
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID)->assertExitCode(0);

        $grant = ScopedAccessGrant::query()->sole();
        $this->assertSame(self::PLATFORM_ACCOUNT_ID, $grant->customer_account_id);
        $this->assertSame(self::PLATFORM_COMPANY_ID, $grant->company_id);
        $this->assertSame('platform-tender-operations', $grant->role_id);
        $this->assertSame(['tender.setup.manage'], $grant->permission_ids);
        $this->assertSame('company', $grant->scope_kind);
        $this->assertSame(self::PLATFORM_COMPANY_ID, $grant->scope_company_id);
        $this->assertSame(['Tender'], $grant->restrictions['phases']);
        $this->assertSame(['ALL_DISCIPLINES'], $grant->restrictions['disciplines']);
        $this->assertSame(['ALL_RECORD_STATES'], $grant->restrictions['recordStates']);

        $this->assertDatabaseHas('tender_setup_bootstrap_states', [
            'bootstrap_key' => 'initial-platform-tender-setup-authority-v1',
            'status' => 'consumed',
            'customer_account_id' => self::PLATFORM_ACCOUNT_ID,
            'scoped_access_grant_id' => $grant->id,
        ]);
        $this->assertDatabaseHas('tender_setup_bootstrap_audits', [
            'customer_account_id' => self::PLATFORM_ACCOUNT_ID,
            'company_id' => self::PLATFORM_COMPANY_ID,
            'scoped_access_grant_id' => $grant->id,
            'actor_kind' => 'owner-authorized-bootstrap',
            'owner_approval_reference' => self::APPROVAL_REFERENCE,
            'reason' => self::REASON,
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'event_type' => 'identity.access-grant.bootstrap-issued',
            'aggregate_type' => 'identity.tender-setup-bootstrap',
            'aggregate_id' => $grant->id,
            'scope_company_id' => self::PLATFORM_COMPANY_ID,
        ]);
    }

    public function test_exact_retry_returns_the_recorded_bootstrap_without_a_second_effect(): void
    {
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID)->assertExitCode(0);
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID)->assertExitCode(0);

        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('tender_setup_bootstrap_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_exact_retry_replays_after_effective_until_has_passed_without_a_second_effect(): void
    {
        $effectiveUntil = '2026-10-28T12:30:00+00:00';

        $this->bootstrap(self::PLATFORM_ACCOUNT_ID, [
            '--effective-until' => $effectiveUntil,
        ])->assertExitCode(0);

        Carbon::setTestNow('2026-10-28 13:00:00+00:00');

        $this->bootstrap(self::PLATFORM_ACCOUNT_ID, [
            '--effective-until' => $effectiveUntil,
        ])->assertExitCode(0);

        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('tender_setup_bootstrap_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_changed_retry_is_rejected_without_a_second_effect(): void
    {
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID)->assertExitCode(0);
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID, ['--reason' => 'Changed owner reason.'])->assertExitCode(2);
        $this->assertDatabaseCount('scoped_access_grants', 1);
        $this->assertDatabaseCount('tender_setup_bootstrap_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_existing_tender_setup_authority_is_rejected_without_consuming_bootstrap(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => 'c3000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::PLATFORM_ACCOUNT_ID,
            'company_id' => self::PLATFORM_COMPANY_ID,
            'role_id' => 'platform-tender-operations',
            'permission_ids' => ['tender.setup.manage'],
            'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company',
            'scope_company_id' => self::PLATFORM_COMPANY_ID,
            'effective_from' => Carbon::now()->subMinute(),
            'effective_until' => Carbon::now()->addYear(),
            'grantor_customer_account_id' => self::PLATFORM_ACCOUNT_ID,
            'issuance_kind' => 'platform-protected-admin',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);

        $this->bootstrap(self::PLATFORM_ACCOUNT_ID)->assertExitCode(2);
        $this->assertDatabaseHas('tender_setup_bootstrap_states', ['bootstrap_key' => 'initial-platform-tender-setup-authority-v1', 'status' => 'pending']);
        $this->assertDatabaseCount('tender_setup_bootstrap_audits', 0);
    }

    public function test_missing_or_ineligible_account_cannot_consume_the_bootstrap(): void
    {
        $this->bootstrap('c2000000-0000-0000-0000-000000000099')->assertExitCode(2);
        $this->bootstrap(self::NON_PLATFORM_ACCOUNT_ID)->assertExitCode(2);

        $this->assertDatabaseHas('tender_setup_bootstrap_states', ['bootstrap_key' => 'initial-platform-tender-setup-authority-v1', 'status' => 'pending']);
        $this->assertDatabaseCount('scoped_access_grants', 0);
        $this->assertDatabaseCount('tender_setup_bootstrap_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_missing_approval_reason_or_valid_future_expiry_cannot_consume_the_bootstrap(): void
    {
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID, ['--owner-approval-reference' => ''])->assertExitCode(2);
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID, ['--reason' => ''])->assertExitCode(2);
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID, ['--effective-until' => '2026-10-28T12:00:00+00:00'])->assertExitCode(2);
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID, ['--effective-until' => 'not-an-instant'])->assertExitCode(2);

        $this->assertDatabaseHas('tender_setup_bootstrap_states', ['bootstrap_key' => 'initial-platform-tender-setup-authority-v1', 'status' => 'pending']);
        $this->assertDatabaseCount('scoped_access_grants', 0);
        $this->assertDatabaseCount('tender_setup_bootstrap_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_ordinary_grants_cannot_persist_without_a_real_grantor(): void
    {
        $this->expectException(QueryException::class);

        ScopedAccessGrant::query()->create([
            'id' => 'c3000000-0000-0000-0000-000000000002',
            'customer_account_id' => self::PLATFORM_ACCOUNT_ID,
            'company_id' => self::PLATFORM_COMPANY_ID,
            'role_id' => 'ordinary-role',
            'permission_ids' => ['ordinary.permission'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company',
            'scope_company_id' => self::PLATFORM_COMPANY_ID,
            'effective_from' => Carbon::now(),
            'effective_until' => Carbon::now()->addDay(),
            'grantor_customer_account_id' => null,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);
    }

    public function test_migration_rollback_refuses_to_erase_a_consumed_bootstrap_authority(): void
    {
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID)->assertExitCode(0);

        $migration = require database_path('migrations/2026_10_28_010000_create_tender_setup_bootstrap_tables.php');

        $this->expectException(\LogicException::class);
        $migration->down();
    }

    public function test_bootstrap_audit_is_append_only(): void
    {
        $this->bootstrap(self::PLATFORM_ACCOUNT_ID)->assertExitCode(0);
        $auditId = DB::table('tender_setup_bootstrap_audits')->value('id');

        $this->expectException(QueryException::class);
        DB::table('tender_setup_bootstrap_audits')->where('id', $auditId)->update(['reason' => 'Rewritten reason']);
    }

    /** @param array<string,string> $overrides */
    private function bootstrap(string $customerAccountId, array $overrides = []): PendingCommand
    {
        return $this->artisan('identity-access:bootstrap-tender-setup', [
            'customer-account-id' => $customerAccountId,
            '--owner-approval-reference' => self::APPROVAL_REFERENCE,
            '--reason' => self::REASON,
            '--effective-until' => self::EFFECTIVE_UNTIL,
            ...$overrides,
        ]);
    }
}
