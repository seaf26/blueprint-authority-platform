<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Contracts\IssuedTenderDocumentsReader;
use App\Modules\Tender\Services\ReviseSealedTenderBid;
use App\Modules\Tender\Services\SubmitSealedTenderBid;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

final class TenderBidRevisionConcurrencyTest extends TestCase
{
    use DatabaseMigrations;

    private const OWNER = 'ac000000-0000-4000-8000-000000000001';

    private const BIDDER = 'ac000000-0000-4000-8000-000000000002';

    private const PROJECT = 'ac000000-0000-4000-8000-000000000003';

    private const TENDER = 'ac000000-0000-4000-8000-000000000004';

    private const ACCOUNT = 'ac000000-0000-4000-8000-000000000005';

    private const BID = 'ac000000-0000-4000-8000-000000000006';

    private const REGISTRATION = 'ac000000-0000-4000-8000-000000000007';

    private const DRAFT = 'ac000000-0000-4000-8000-000000000008';

    private const TECHNICAL = 'ac000000-0000-4000-8000-000000000009';

    private const REVISION_TECHNICAL = 'ac000000-0000-4000-8000-000000000012';

    private const ENVELOPE = 'ac000000-0000-4000-8000-000000000010';

    private const OWNER_ACCOUNT = 'ac000000-0000-4000-8000-000000000011';

    private User $bidder;

    protected function setUp(): void
    {
        parent::setUp();
        self::assertSame('mysql', DB::connection()->getDriverName(), 'Concurrency evidence must run against MySQL.');

        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::BIDDER, 'label' => 'Synthetic Bidder', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $owner = User::factory()->create();
        $this->bidder = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::BIDDER, 'label' => 'Synthetic Estimator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::ACCOUNT, 'user_id' => $this->bidder->id]);
        CustomerAccount::query()->create(['id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'label' => 'Synthetic Procurement', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::OWNER_ACCOUNT, 'user_id' => $owner->id]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Concurrency Project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $owner->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1,
            'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:bid-revision-race:v1'],
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'package_number' => 'TND-REVISION-RACE', 'scope_kind' => 'full_project', 'section_refs' => '[]', 'state' => 'published',
            'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::OWNER_ACCOUNT,
            'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'seed-revision-race-package',
            'command_fingerprint' => hash('sha256', 'seed-revision-race-package'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'initial_deadline' => now()->subDays(2),
            'resubmission_deadline' => now()->subDay(), 'bid_deadline' => now()->addDay(), 'opening_at' => now()->addDays(3),
            'bid_bond_required' => false, 'required_evidence_kinds' => '[]', 'required_evidence_formats' => '{}',
            'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'created_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => self::ACCOUNT, 'company_id' => self::BIDDER,
            'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.bid.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER,
            'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1, 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addDays(5), 'grantor_customer_account_id' => self::ACCOUNT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_registrations')->insert([
            'id' => self::REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::BIDDER,
            'representative_customer_account_id' => self::ACCOUNT, 'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'seed-revision-race-registration', 'command_fingerprint' => hash('sha256', 'seed-revision-race-registration'), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_sealed_bids')->insert([
            'id' => self::BID, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::BIDDER,
            'registration_id' => self::REGISTRATION, 'submitted_by_customer_account_id' => self::ACCOUNT, 'package_business_version' => 1,
            'business_version' => 1, 'record_version' => 1, 'server_received_at' => now(), 'command_id' => 'seed-revision-race-bid',
            'command_fingerprint' => hash('sha256', 'seed-revision-race-bid'), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.self::TECHNICAL, 'file_version_id' => self::TECHNICAL, 'file_id' => (string) Str::uuid(),
            'filename' => 'synthetic-technical.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::ACCOUNT,
            'uploader_company_id' => self::BIDDER, 'server_recorded_at' => now(), 'object_version_id' => 'synthetic-race-file-version',
            'checksum_sha256' => hash('sha256', self::TECHNICAL), 'project_id' => self::PROJECT, 'scope_company_id' => self::BIDDER,
            'scope_contract_id' => null, 'scope_tender_id' => self::TENDER, 'owning_record_type' => 'tender.bid-draft',
            'owning_record_id' => self::DRAFT, 'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null, 'correction' => null, 'evidence_kind' => null, 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.self::REVISION_TECHNICAL, 'file_version_id' => self::REVISION_TECHNICAL, 'file_id' => (string) Str::uuid(),
            'filename' => 'synthetic-revision-technical.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::ACCOUNT,
            'uploader_company_id' => self::BIDDER, 'server_recorded_at' => now(), 'object_version_id' => 'synthetic-race-revision-version',
            'checksum_sha256' => hash('sha256', self::REVISION_TECHNICAL), 'project_id' => self::PROJECT, 'scope_company_id' => self::BIDDER,
            'scope_contract_id' => null, 'scope_tender_id' => self::TENDER, 'owning_record_type' => 'tender.bid',
            'owning_record_id' => self::BID, 'owning_business_version' => 2, 'lifecycle' => 'original',
            'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null,
            'evidence_kind' => 'sealed-bid-revision-technical', 'expires_at' => null, 'created_at' => now(),
        ]);
        DB::table('tender_bid_drafts')->insert([
            'id' => self::DRAFT, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::BIDDER,
            'registration_id' => self::REGISTRATION, 'created_by_customer_account_id' => self::ACCOUNT, 'package_business_version' => 1,
            'status' => 'submitted', 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_bid_draft_financial_envelopes')->insert([
            'id' => self::ENVELOPE, 'draft_id' => self::DRAFT, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::BIDDER, 'registration_id' => self::REGISTRATION, 'created_by_customer_account_id' => self::ACCOUNT,
            'command_id' => 'seed-revision-race-envelope', 'content_sha256' => hash('sha256', 'synthetic-encrypted-envelope'),
            'ciphertext' => str_repeat('s', 24), 'nonce' => str_repeat('n', 12), 'authentication_tag' => str_repeat('t', 16), 'created_at' => now(),
        ]);
    }

    protected function tearDown(): void
    {
        try {
            parent::tearDown();
        } finally {
            // Keep later RefreshDatabase tests from trusting a schema when migration rollback failed.
            RefreshDatabaseState::$migrated = false;
        }
    }

    public function test_bid_revision_denies_if_login_account_is_lost_before_transactional_receipt_lookup(): void
    {
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->twice()
            ->with((int) $this->bidder->getAuthIdentifier())
            ->andReturn(self::ACCOUNT, null);

        $result = app(ReviseSealedTenderBid::class)->execute($this->bidder, self::TENDER, [
            'command_id' => 'revision-identity-loss-001',
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'current_bid_id' => self::BID,
            'current_bid_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => self::REVISION_TECHNICAL,
            'financial_envelope_id' => self::ENVELOPE,
        ]);

        self::assertSame('denied', $result['status']);
        self::assertDatabaseCount('tender_bid_revisions', 0);
        self::assertDatabaseCount('tender_bid_revision_heads', 0);
        self::assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid', 'aggregate_id' => self::BID]);
    }

    public function test_sealed_bid_submission_denies_if_login_account_is_lost_before_transactional_package_lookup(): void
    {
        $this->mock(IssuedTenderDocumentsReader::class)
            ->shouldReceive('execute')
            ->once()
            ->with($this->bidder, self::TENDER)
            ->andReturn(['status' => 'ready']);
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->twice()
            ->with((int) $this->bidder->getAuthIdentifier())
            ->andReturn(self::ACCOUNT, null);

        $result = app(SubmitSealedTenderBid::class)->execute($this->bidder, self::TENDER, [
            'command_id' => 'sealed-bid-identity-loss-001',
            'expected_concurrency_version' => 1,
            'business_version' => 1,
            'package_version' => 1,
            'technical_file_version_id' => self::TECHNICAL,
            'financial_envelope_id' => self::ENVELOPE,
        ]);

        self::assertSame('denied', $result['status']);
        self::assertDatabaseCount('tender_bid_revisions', 0);
        self::assertDatabaseCount('tender_bid_revision_heads', 0);
        self::assertSame(0, DB::table('tender_sealed_bids')->where('command_id', 'sealed-bid-identity-loss-001')->count());
        self::assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid', 'aggregate_id' => self::BID]);
    }

    public function test_two_mysql_revision_commands_serialize_and_only_one_advances_the_current_head(): void
    {
        if (! function_exists('pcntl_fork')) {
            self::markTestSkipped('pcntl is required to create concurrent MySQL request processes.');
        }

        $suffix = bin2hex(random_bytes(8));
        $barrier = sys_get_temp_dir().'/tender-revision-start-'.$suffix;
        $outputs = [sys_get_temp_dir().'/tender-revision-a-'.$suffix, sys_get_temp_dir().'/tender-revision-b-'.$suffix];
        $children = [];
        try {
            foreach ($outputs as $index => $output) {
                $pid = pcntl_fork();
                if ($pid === -1) {
                    self::fail('Unable to fork concurrent revision worker.');
                }
                if ($pid === 0) {
                    $until = microtime(true) + 5;
                    while (! is_file($barrier) && microtime(true) < $until) {
                        usleep(1000);
                    }
                    DB::purge('mysql');
                    try {
                        $user = User::query()->findOrFail($this->bidder->id);
                        $result = app(ReviseSealedTenderBid::class)->execute($user, self::TENDER, [
                            'command_id' => 'concurrent-revision-'.$index.'-'.$suffix,
                            'expected_concurrency_version' => 1, 'business_version' => 1, 'current_bid_id' => self::BID,
                            'current_bid_version' => 1, 'package_version' => 1, 'technical_file_version_id' => self::REVISION_TECHNICAL,
                            'financial_envelope_id' => self::ENVELOPE,
                        ]);
                        file_put_contents($output, json_encode($result, JSON_THROW_ON_ERROR));
                        exit(0);
                    } catch (\Throwable $exception) {
                        file_put_contents($output, json_encode(['child_error' => $exception::class.': '.$exception->getMessage()]));
                        exit(1);
                    }
                }
                $children[] = $pid;
            }
            touch($barrier);
            $exits = [];
            foreach ($children as $pid) {
                pcntl_waitpid($pid, $status);
                $exits[] = pcntl_wifexited($status) ? pcntl_wexitstatus($status) : 1;
            }
            self::assertSame([0, 0], $exits, 'Both concurrent command processes must return a domain result.');
            $results = array_map(static fn (string $path): array => json_decode((string) file_get_contents($path), true, flags: JSON_THROW_ON_ERROR), $outputs);
            self::assertSame(['revised', 'stale'], collect($results)->pluck('status')->sort()->values()->all());
            self::assertDatabaseCount('tender_bid_revisions', 1);
            self::assertDatabaseHas('tender_bid_revision_heads', ['base_bid_id' => self::BID, 'current_business_version' => 2, 'record_version' => 2]);
        } finally {
            foreach ($children as $pid) {
                if (function_exists('pcntl_waitpid')) {
                    pcntl_waitpid($pid, $status, WNOHANG);
                }
            }
            @unlink($barrier);
            foreach ($outputs as $output) {
                @unlink($output);
            }
        }
    }

    public function test_mysql_close_race_rejects_a_revision_that_reaches_the_authoritative_deadline_while_waiting_for_the_package_lock(): void
    {
        if (! function_exists('pcntl_fork')) {
            self::markTestSkipped('pcntl is required to create a concurrent MySQL revision worker.');
        }

        DB::table('tender_bid_deadline_versions')->insert([
            'id' => (string) Str::uuid(),
            'tender_package_id' => self::TENDER,
            'project_id' => self::PROJECT,
            'business_version' => 2,
            'deadline_at' => now()->addSeconds(2)->startOfSecond(),
            'reason' => 'Synthetic close-race deadline.',
            'actor_customer_account_id' => self::OWNER_ACCOUNT,
            'role_reference' => 'owner-procurement-manager',
            'command_id' => 'seed-close-race-deadline-'.bin2hex(random_bytes(8)),
            'command_fingerprint' => hash('sha256', 'seed-close-race-deadline'),
            'created_at' => now(),
        ]);
        $connectionName = 'tender_bid_close_race_blocker';
        config(['database.connections.'.$connectionName => DB::connection()->getConfig()]);
        DB::purge($connectionName);
        $blocker = DB::connection($connectionName);
        $resultPath = sys_get_temp_dir().'/tender-revision-close-race-'.bin2hex(random_bytes(8));
        $pid = null;

        try {
            $blocker->beginTransaction();
            self::assertNotNull($blocker->table('tender_packages')->where('id', self::TENDER)->lockForUpdate()->first());
            $pid = pcntl_fork();
            if ($pid === -1) {
                self::fail('Unable to fork the deadline-close revision worker.');
            }
            if ($pid === 0) {
                DB::disconnect();
                DB::purge();
                DB::reconnect();
                try {
                    $user = User::query()->findOrFail($this->bidder->id);
                    $result = app(ReviseSealedTenderBid::class)->execute($user, self::TENDER, [
                        'command_id' => 'close-race-revision-'.bin2hex(random_bytes(8)),
                        'expected_concurrency_version' => 1,
                        'business_version' => 1,
                        'current_bid_id' => self::BID,
                        'current_bid_version' => 1,
                        'package_version' => 1,
                        'technical_file_version_id' => self::REVISION_TECHNICAL,
                        'financial_envelope_id' => self::ENVELOPE,
                    ]);
                    file_put_contents($resultPath, json_encode($result, JSON_THROW_ON_ERROR));
                    exit(0);
                } catch (\Throwable $exception) {
                    file_put_contents($resultPath, json_encode(['child_error' => $exception::class.': '.$exception->getMessage()]));
                    exit(1);
                }
            }

            sleep(3);
            $blocker->commit();
            pcntl_waitpid($pid, $status);
            self::assertSame(0, pcntl_wexitstatus($status));
            $result = json_decode((string) file_get_contents($resultPath), true, 512, JSON_THROW_ON_ERROR);
            self::assertSame('window-closed', $result['status']);
            self::assertDatabaseCount('tender_bid_revisions', 0);
            self::assertDatabaseCount('tender_bid_revision_heads', 0);
            self::assertDatabaseMissing('outbox_messages', ['aggregate_type' => 'tender.bid', 'aggregate_id' => self::BID]);
        } finally {
            if (is_int($pid) && $pid > 0) {
                pcntl_waitpid($pid, $status, WNOHANG);
            }
            if ($blocker->transactionLevel() > 0) {
                $blocker->rollBack();
            }
            DB::purge($connectionName);
            @unlink($resultPath);
        }
    }
}
