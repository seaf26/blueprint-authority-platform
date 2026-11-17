<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderOpeningConfigurationTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = 'ac000000-0000-4000-8000-000000000001';

    private const PROJECT_ID = 'ac000000-0000-4000-8000-000000000002';

    private const TENDER_ID = 'ac000000-0000-4000-8000-000000000003';

    private const PROCUREMENT_ACCOUNT_ID = 'ac000000-0000-4000-8000-000000000004';

    private const CHAIR_ACCOUNT_ID = 'ac000000-0000-4000-8000-000000000005';

    private const MEMBER_ACCOUNT_ID = 'ac000000-0000-4000-8000-000000000006';

    private User $procurement;

    private User $chair;

    private User $member;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-10-26 09:00:00 UTC');

        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        $this->procurement = $this->account(self::PROCUREMENT_ACCOUNT_ID, 'Procurement');
        $this->chair = $this->account(self::CHAIR_ACCOUNT_ID, 'Committee Chair');
        $this->member = $this->account(self::MEMBER_ACCOUNT_ID, 'Committee Member');

        Project::query()->create([
            'id' => self::PROJECT_ID, 'label' => 'Synthetic Tender Project', 'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $this->procurement->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-opening:v1'],
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER_ID, 'project_id' => self::PROJECT_ID, 'owner_company_id' => self::OWNER_COMPANY_ID,
            'package_number' => 'TND-20261026-001', 'scope_kind' => 'full', 'section_refs' => '[]', 'state' => 'published',
            'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::PROCUREMENT_ACCOUNT_ID,
            'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'publish-tender-opening-test',
            'command_fingerprint' => hash('sha256', 'publish-tender-opening-test'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER_ID,
            'initial_deadline' => '2026-10-27 06:00:00', 'resubmission_deadline' => '2026-10-28 06:00:00',
            'bid_deadline' => '2026-10-29 06:00:00', 'opening_at' => '2026-10-30 06:00:00',
            'bid_bond_required' => false, 'required_evidence_kinds' => json_encode([], JSON_THROW_ON_ERROR),
            'required_evidence_formats' => json_encode([], JSON_THROW_ON_ERROR),
            'configured_by_customer_account_id' => self::PROCUREMENT_ACCOUNT_ID, 'created_at' => now(),
        ]);

        $this->grant(self::PROCUREMENT_ACCOUNT_ID, 'owner-procurement-manager', ['tender.opening.configure']);
        $this->grant(self::CHAIR_ACCOUNT_ID, 'owner-tender-committee-chair', ['tender.opening.attend']);
        $this->grant(self::MEMBER_ACCOUNT_ID, 'owner-tender-committee-member', ['tender.opening.attend']);
        Passport::actingAs($this->procurement);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_procurement_configures_an_exact_tender_committee_and_minimum_attendance_before_opening(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-001', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2,
            'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.version', 1)
            ->assertJsonPath('data.required_attendance', 2)
            ->assertJsonPath('data.chair_account_id', self::CHAIR_ACCOUNT_ID)
            ->assertJsonPath('data.member_count', 2)
            ->assertJsonMissingPath('data.financial_file_versions');

        $this->assertDatabaseHas('tender_opening_configurations', [
            'tender_package_id' => self::TENDER_ID, 'business_version' => 1,
            'chair_customer_account_id' => self::CHAIR_ACCOUNT_ID, 'required_attendance' => 2,
        ]);
        $this->assertDatabaseCount('tender_opening_committee_members', 2);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.opening.configure', 'tender_package_id' => self::TENDER_ID]);
        $configurationId = DB::table('tender_opening_configurations')->value('id');
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.opening-configuration', 'aggregate_id' => $configurationId]);
    }

    public function test_opening_schedule_must_follow_the_latest_extended_bid_deadline(): void
    {
        $this->addBidDeadlineExtension('2026-11-01 06:00:00');

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-before-latest-deadline', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2,
            'openingAt' => '2026-10-31T09:00:00+03:00',
        ])->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_OPENING_SCHEDULE_INVALID');

        $this->assertDatabaseCount('tender_opening_configurations', 0);
        $this->assertDatabaseCount('tender_opening_committee_members', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_opening_schedule_after_the_latest_extended_bid_deadline_is_accepted(): void
    {
        $this->addBidDeadlineExtension('2026-11-01 06:00:00');

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-after-latest-deadline', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2,
            'openingAt' => '2026-11-02T09:00:00+03:00',
        ])->assertCreated()->assertJsonPath('data.version', 1);
    }

    public function test_configuration_cannot_name_an_account_without_current_committee_authority(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-invalid-member', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::PROCUREMENT_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_OPENING_GUARD_FAILED');

        $this->assertDatabaseCount('tender_opening_configurations', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_designated_chair_needs_the_chair_attendance_role_but_not_bid_open_authority(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-member-cannot-chair', 'expectedVersion' => 0,
            'chairAccountId' => self::MEMBER_ACCOUNT_ID,
            'memberAccountIds' => [self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 1, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_OPENING_GUARD_FAILED');

        $this->assertDatabaseCount('tender_opening_configurations', 0);
        $this->assertDatabaseCount('tender_opening_committee_members', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_configuration_retry_replays_exactly_and_changed_payload_reusing_command_conflicts(): void
    {
        $payload = [
            'commandId' => 'opening-config-idempotent', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ];
        $first = $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', $payload)->assertCreated();
        $configurationId = $first->json('data.id');

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', $payload)
            ->assertOk()->assertJsonPath('data.id', $configurationId);

        $payload['requiredAttendance'] = 1;
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', $payload)
            ->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $this->assertDatabaseCount('tender_opening_configurations', 1);
        $this->assertDatabaseCount('tender_opening_committee_members', 2);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_configuration_requires_current_procurement_grant_for_the_exact_tender(): void
    {
        ScopedAccessGrant::query()->where('customer_account_id', self::PROCUREMENT_ACCOUNT_ID)->update(['permission_ids' => []]);

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-forbidden', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertForbidden();

        $this->assertDatabaseCount('tender_opening_configurations', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_opening_configuration_and_check_in_validation_errors_are_private_no_store(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [])
            ->assertUnprocessable()
            ->assertHeader('Cache-Control', 'no-store, private');

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', [])
            ->assertUnprocessable()
            ->assertHeader('Cache-Control', 'no-store, private');

        $this->assertDatabaseCount('tender_opening_configurations', 0);
        $this->assertDatabaseCount('tender_opening_attendance', 0);
    }

    public function test_opening_configuration_denies_if_procurement_login_identity_disappears_inside_transaction(): void
    {
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->procurement->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::PROCUREMENT_ACCOUNT_ID)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'identity-loss-opening-config',
            'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2,
            'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Procurement login mapping during the command transaction.');
        $this->assertDatabaseCount('tender_opening_configurations', 0);
        $this->assertDatabaseCount('tender_opening_committee_members', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_opening_workspace_reports_quorum_and_financial_protection_without_bid_data(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-read-model', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.configuration.required_attendance', 2)
            ->assertJsonPath('data.attendance.present_count', 0)
            ->assertJsonPath('data.readiness.can_open', false)
            ->assertJsonPath('data.readiness.blockers.0', 'scheduled-time-not-reached')
            ->assertJsonPath('data.readiness.blockers.1', 'attendance-threshold-not-met')
            ->assertJsonPath('data.readiness.blockers.2', 'financial-envelope-protection-unvalidated')
            ->assertJsonMissingPath('data.financial_file_versions')
            ->assertJsonMissingPath('data.disclosed_amounts');

        Passport::actingAs($this->chair);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonPath('data.eligible_members', []);
    }

    public function test_opening_workspace_fails_closed_when_committee_configuration_is_missing(): void
    {
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.configuration', null)
            ->assertJsonPath('data.attendance.present_count', 0)
            ->assertJsonPath('data.attendance.required_count', null)
            ->assertJsonPath('data.readiness.can_open', false)
            ->assertJsonPath('data.readiness.quorum_met', false)
            ->assertJsonPath('data.readiness.blockers.0', 'committee-configuration-missing')
            ->assertJsonMissingPath('data.financial_file_versions')
            ->assertJsonMissingPath('data.disclosed_amounts')
            ->assertJsonMissingPath('data.ciphertext');

        $this->assertDatabaseCount('tender_opening_configurations', 0);
        $this->assertDatabaseCount('tender_opening_attendance', 0);
    }

    public function test_attendance_from_an_old_configuration_does_not_satisfy_reconfigured_quorum(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-old-committee', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID],
            'requiredAttendance' => 1, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated()->assertJsonPath('data.version', 1);

        Carbon::setTestNow('2026-10-30 06:00:00 UTC');
        Passport::actingAs($this->chair);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'old-committee-chair-check-in'])
            ->assertCreated();

        Carbon::setTestNow('2026-10-30 06:01:00 UTC');
        Passport::actingAs($this->procurement);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-new-committee', 'expectedVersion' => 1,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-11-02T09:00:00+03:00',
        ])->assertCreated()->assertJsonPath('data.version', 2);

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonPath('data.configuration.version', 2)
            ->assertJsonPath('data.configuration.required_attendance', 2)
            ->assertJsonPath('data.configuration.members.0.checked_in', false)
            ->assertJsonPath('data.attendance.present_count', 0)
            ->assertJsonPath('data.readiness.quorum_met', false)
            ->assertJsonPath('data.readiness.can_open', false)
            ->assertJsonFragment(['attendance-threshold-not-met'])
            ->assertJsonMissingPath('data.financial_file_versions')
            ->assertJsonMissingPath('data.disclosed_amounts')
            ->assertJsonMissingPath('data.ciphertext');

        $this->assertDatabaseCount('tender_opening_attendance', 1);
    }

    public function test_official_opening_stays_disabled_after_schedule_and_quorum_are_satisfied(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-protection-gate', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();

        Carbon::setTestNow('2026-10-30 06:00:00 UTC');
        Passport::actingAs($this->chair);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'chair-protection-check-in'])
            ->assertCreated();
        Passport::actingAs($this->member);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'member-protection-check-in'])
            ->assertCreated();

        Passport::actingAs($this->chair);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonPath('data.readiness.time_reached', true)
            ->assertJsonPath('data.readiness.quorum_met', true)
            ->assertJsonPath('data.readiness.can_open', false)
            ->assertJsonPath('data.financial_envelope_protection', 'unvalidated')
            ->assertJsonPath('data.readiness.blockers.0', 'financial-envelope-protection-unvalidated')
            ->assertJsonMissingPath('data.financial_file_versions')
            ->assertJsonMissingPath('data.disclosed_amounts')
            ->assertJsonMissingPath('data.ciphertext');
    }

    public function test_workspace_requires_rescheduling_when_a_deadline_extension_passes_the_configured_opening(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-before-later-extension', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();

        $this->addBidDeadlineExtension('2026-11-01 06:00:00');

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonPath('data.readiness.blockers.0', 'opening-before-current-bid-deadline')
            ->assertJsonMissingPath('data.financial_file_versions')
            ->assertJsonMissingPath('data.disclosed_amounts');
    }

    public function test_tender_has_no_direct_financial_envelope_read_or_open_command_route(): void
    {
        $unsafeRoutes = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $target = strtolower($route->uri().' '.($route->getName() ?? ''));
            if (str_contains($target, 'api/v1/tenders')
                && (str_contains($target, 'financial-envelope')
                    || str_contains($target, 'financial_envelope')
                    || str_contains($target, 'commands:open'))) {
                $unsafeRoutes[] = $route->uri();
            }
        }

        self::assertSame([], $unsafeRoutes);
    }

    public function test_procurement_workspace_lists_only_current_tender_scoped_committee_candidates(): void
    {
        $this->account('ac000000-0000-4000-8000-000000000007', 'Other Tender Member');
        $this->grant('ac000000-0000-4000-8000-000000000007', 'owner-tender-committee-member', ['tender.opening.attend']);
        ScopedAccessGrant::query()->where('customer_account_id', 'ac000000-0000-4000-8000-000000000007')->update([
            'scope_tender_id' => 'ac000000-0000-4000-8000-000000000099',
        ]);
        $this->account('ac000000-0000-4000-8000-000000000009', 'Inactive Tender Member');
        $this->grant('ac000000-0000-4000-8000-000000000009', 'owner-tender-committee-member', ['tender.opening.attend']);
        CustomerAccount::query()->whereKey('ac000000-0000-4000-8000-000000000009')->update(['status' => 'inactive']);

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonPath('data.eligible_members.0.account_id', self::CHAIR_ACCOUNT_ID)
            ->assertJsonPath('data.eligible_members.0.role_reference', 'owner-tender-committee-chair')
            ->assertJsonPath('data.eligible_members.1.account_id', self::MEMBER_ACCOUNT_ID)
            ->assertJsonMissing(['account_id' => 'ac000000-0000-4000-8000-000000000007'])
            ->assertJsonMissing(['account_id' => 'ac000000-0000-4000-8000-000000000009'])
            ->assertJsonMissingPath('data.eligible_members.0.user_id');
    }

    public function test_a_non_chair_committee_member_uses_the_member_role_when_the_account_also_has_a_chair_role(): void
    {
        $dualRoleAccountId = 'ac000000-0000-4000-8000-000000000008';
        $dualRoleUser = $this->account($dualRoleAccountId, 'Dual Role Attendee');
        $this->grant($dualRoleAccountId, 'owner-tender-committee-member', ['tender.opening.attend']);
        $this->grant($dualRoleAccountId, 'owner-tender-committee-chair', ['tender.opening.attend']);

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-dual-role', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, $dualRoleAccountId],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();

        $this->assertDatabaseHas('tender_opening_committee_members', [
            'customer_account_id' => $dualRoleAccountId,
            'role_reference' => 'owner-tender-committee-member',
        ]);

        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonFragment(['account_id' => $dualRoleAccountId, 'role_reference' => 'owner-tender-committee-chair']);

        Passport::actingAs($dualRoleUser);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonPath('data.viewer_role', 'owner-tender-committee-member');
    }

    public function test_a_configured_dual_role_chair_is_reported_as_chair(): void
    {
        $dualRoleAccountId = 'ac000000-0000-4000-8000-000000000008';
        $dualRoleUser = $this->account($dualRoleAccountId, 'Dual Role Chair');
        $this->grant($dualRoleAccountId, 'owner-tender-committee-member', ['tender.opening.attend']);
        $this->grant($dualRoleAccountId, 'owner-tender-committee-chair', ['tender.opening.attend']);

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-dual-role-chair', 'expectedVersion' => 0,
            'chairAccountId' => $dualRoleAccountId,
            'memberAccountIds' => [$dualRoleAccountId, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();

        Passport::actingAs($dualRoleUser);
        $this->getJson('/api/v1/tenders/'.self::TENDER_ID.'/opening')
            ->assertOk()
            ->assertJsonPath('data.viewer_role', 'owner-tender-committee-chair');
    }

    public function test_openings_list_includes_only_tenders_with_current_opening_authority(): void
    {
        $this->getJson('/api/v1/tenders/my-openings')
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.project_id', self::PROJECT_ID)
            ->assertJsonPath('data.0.viewer_role', 'owner-procurement-manager')
            ->assertJsonPath('data.0.can_read_status', false)
            ->assertJsonMissingPath('data.0.financial_file_versions');

        $procurementGrant = ScopedAccessGrant::query()
            ->where('customer_account_id', self::PROCUREMENT_ACCOUNT_ID)
            ->firstOrFail();
        $procurementGrant->permission_ids = ['tender.opening.configure', 'tender.status.read'];
        $procurementGrant->save();
        $this->getJson('/api/v1/tenders/my-openings')
            ->assertOk()
            ->assertJsonPath('data.0.viewer_role', 'owner-procurement-manager')
            ->assertJsonPath('data.0.can_read_status', true);

        Passport::actingAs($this->chair);
        $this->getJson('/api/v1/tenders/my-openings')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.viewer_role', 'owner-tender-committee-chair')
            ->assertJsonPath('data.0.can_read_status', false);

        $unappointed = $this->account('ac000000-0000-4000-8000-000000000010', 'Unappointed Account');
        Passport::actingAs($unappointed);
        $this->getJson('/api/v1/tenders/my-openings')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_owner_company_type_can_read_openings_with_current_tender_authority(): void
    {
        Company::query()->whereKey(self::OWNER_COMPANY_ID)->update(['company_types' => ['Owner']]);

        $this->getJson('/api/v1/tenders/my-openings')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tender_id', self::TENDER_ID)
            ->assertJsonPath('data.0.viewer_role', 'owner-procurement-manager')
            ->assertJsonPath('data.0.can_read_status', false)
            ->assertJsonMissingPath('data.0.financial_file_versions');
    }

    public function test_only_an_appointed_authenticated_member_can_check_in_at_the_scheduled_opening_time(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-attendance', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();

        Passport::actingAs($this->chair);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'chair-check-in-early'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_OPENING_NOT_SCHEDULED');

        Carbon::setTestNow('2026-10-30 06:00:00 UTC');
        Passport::actingAs($this->procurement);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'procurement-check-in'])
            ->assertForbidden();
        $this->assertDatabaseCount('tender_opening_attendance', 0);

        Passport::actingAs($this->chair);
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'chair-check-in-001'])
            ->assertCreated()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('data.status', 'checked-in')
            ->assertJsonPath('data.role_reference', 'owner-tender-committee-chair');
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'chair-check-in-001'])
            ->assertOk()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('data.status', 'checked-in');
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', ['commandId' => 'chair-check-in-002'])
            ->assertConflict()->assertJsonPath('error.code', 'TENDER_OPENING_ALREADY_ATTENDED');
        $this->assertDatabaseHas('tender_opening_attendance', [
            'tender_package_id' => self::TENDER_ID, 'customer_account_id' => self::CHAIR_ACCOUNT_ID,
        ]);

        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.opening.attend', 'tender_package_id' => self::TENDER_ID]);
    }

    public function test_current_committee_role_does_not_allow_an_unappointed_account_to_check_in(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-nonmember', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();

        $nonMember = $this->account('ac000000-0000-4000-8000-000000000011', 'Current Role, Not Appointed');
        $this->grant('ac000000-0000-4000-8000-000000000011', 'owner-tender-committee-member', ['tender.opening.attend']);
        Carbon::setTestNow('2026-10-30 06:00:00 UTC');
        Passport::actingAs($nonMember);
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();

        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', [
            'commandId' => 'unappointed-member-check-in',
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        $this->assertDatabaseCount('tender_opening_attendance', 0);
        $this->assertDatabaseCount('tender_package_audits', $auditCount);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
    }

    public function test_opening_check_in_denies_if_committee_login_identity_disappears_inside_transaction(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/configurations', [
            'commandId' => 'opening-config-identity-loss', 'expectedVersion' => 0,
            'chairAccountId' => self::CHAIR_ACCOUNT_ID,
            'memberAccountIds' => [self::CHAIR_ACCOUNT_ID, self::MEMBER_ACCOUNT_ID],
            'requiredAttendance' => 2, 'openingAt' => '2026-10-30T09:00:00+03:00',
        ])->assertCreated();
        Carbon::setTestNow('2026-10-30 06:00:00 UTC');
        Passport::actingAs($this->chair);

        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->chair->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::CHAIR_ACCOUNT_ID)->delete();
        });

        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/tenders/'.self::TENDER_ID.'/opening/attendance', [
            'commandId' => 'chair-identity-loss-check-in',
        ])->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the committee login mapping during the command transaction.');
        $this->assertDatabaseCount('tender_opening_attendance', 0);
        $this->assertDatabaseCount('tender_package_audits', $auditCount);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
    }

    private function account(string $accountId, string $label): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);

        return $user;
    }

    /** @param list<string> $permissions */
    private function grant(string $accountId, string $roleId, array $permissions): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => $roleId, 'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'tender', 'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => self::TENDER_ID, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addMonth(),
            'grantor_customer_account_id' => self::PROCUREMENT_ACCOUNT_ID,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
    }

    private function addBidDeadlineExtension(string $deadlineAt): void
    {
        DB::table('tender_bid_deadline_versions')->insert([
            'id' => (string) Str::uuid(),
            'tender_package_id' => self::TENDER_ID,
            'project_id' => self::PROJECT_ID,
            'business_version' => 2,
            'deadline_at' => $deadlineAt,
            'reason' => 'Synthetic deadline extension for opening guard regression',
            'actor_customer_account_id' => self::PROCUREMENT_ACCOUNT_ID,
            'role_reference' => 'owner-procurement-manager',
            'command_id' => 'synthetic-opening-test-deadline-extension',
            'command_fingerprint' => hash('sha256', 'synthetic-opening-test-deadline-extension'),
            'created_at' => now(),
        ]);
    }
}
