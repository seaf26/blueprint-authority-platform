<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\ContractWorkItemSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use App\Modules\Site\DTOs\SiteAcceptedQuantityForPayment;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class SubmitIpcClaimTest extends TestCase
{
    use DatabaseMigrations;

    public function test_payments_owns_immutable_ipc_claim_source_rows_and_command_receipts(): void
    {
        self::assertTrue(Schema::hasTable('payment_ipc_claims'));
        self::assertTrue(Schema::hasTable('payment_ipc_claim_lines'));
        self::assertTrue(Schema::hasTable('payment_ipc_claim_commands'));
        self::assertTrue(Schema::hasTable('payment_ipc_audits'));
    }

    public function test_contractor_without_current_payment_submit_grant_is_denied(): void
    {
        $contractorCompany = '93000000-0000-0000-0000-000000000001';
        $ownerCompany = '93000000-0000-0000-0000-000000000002';
        $projectId = '94000000-0000-0000-0000-000000000001';
        $contractId = '95000000-0000-0000-0000-000000000001';
        $accountId = '96000000-0000-0000-0000-000000000001';

        Company::query()->create(['id' => $contractorCompany, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => $ownerCompany, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $contractorCompany, 'label' => 'No Payment Grant', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        DB::table('projects')->insert(['id' => $projectId, 'label' => 'Synthetic Payment Project', 'owner_company_id' => $ownerCompany, 'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => json_encode(['fixture:payment-claim:v1'], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->insert(['id' => $contractId, 'project_id' => $projectId, 'owner_company_id' => $ownerCompany, 'awarded_company_id' => $contractorCompany, 'tender_package_id' => '97000000-0000-0000-0000-000000000001', 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '97000000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => '98000000-0000-0000-0000-000000000001', 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $this->mock(SiteContractSourceReader::class, function ($mock) use ($contractId, $projectId, $contractorCompany, $ownerCompany): void {
            $mock->shouldReceive('contractForSiteForUpdate')->once()->with($contractId)->andReturn(new SiteContractSnapshot($contractId, $projectId, $ownerCompany, $contractorCompany, '98000000-0000-0000-0000-000000000001', 'Active', 'Available', 'PendingApproval', 1));
            $mock->shouldReceive('contractForSite')->once()->with($contractId)->andReturn(new SiteContractSnapshot($contractId, $projectId, $ownerCompany, $contractorCompany, '98000000-0000-0000-0000-000000000001', 'Active', 'Available', 'PendingApproval', 1));
        });
        Passport::actingAs($user);

        $this->postJson('/api/v1/contracts/'.$contractId.'/payment-ipc-claims', [
            'lines' => [[
                'acceptedQuantityId' => '99000000-0000-0000-0000-000000000001',
                'acceptedQuantityBusinessVersion' => 1,
                'claimedQuantity' => '1.000000000',
            ]],
        ], ['Idempotency-Key' => 'payment-claim-no-grant-001'])->assertForbidden();
        $this->getJson('/api/v1/contracts/'.$contractId.'/payment-ipc-claim-options')->assertForbidden();

        self::assertSame(0, DB::table('payment_ipc_claims')->count());
        self::assertSame(0, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());
    }

    public function test_authorized_contractor_submits_exact_a_and_b_sources_and_replay_is_idempotent(): void
    {
        $contractorCompany = '93100000-0000-0000-0000-000000000001';
        $ownerCompany = '93100000-0000-0000-0000-000000000002';
        $projectId = '94100000-0000-0000-0000-000000000001';
        $contractId = '95100000-0000-0000-0000-000000000001';
        $accountId = '96100000-0000-0000-0000-000000000001';
        $termsFileVersionId = '98100000-0000-0000-0000-000000000001';
        $user = User::factory()->create();
        Company::query()->create(['id' => $contractorCompany, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => $ownerCompany, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $contractorCompany, 'label' => 'Payment Submitter', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        DB::table('projects')->insert(['id' => $projectId, 'label' => 'Synthetic Payment Project', 'owner_company_id' => $ownerCompany, 'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => json_encode(['fixture:payment-claim:v1'], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->insert(['id' => $contractId, 'project_id' => $projectId, 'owner_company_id' => $ownerCompany, 'awarded_company_id' => $contractorCompany, 'tender_package_id' => '97100000-0000-0000-0000-000000000001', 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '97100000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => $termsFileVersionId, 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->create(['id' => '99100000-0000-0000-0000-000000000001', 'customer_account_id' => $accountId, 'company_id' => $contractorCompany, 'role_id' => 'contractor-site-engineer', 'permission_ids' => ['payments.ipc.submit'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $projectId, 'scope_tender_id' => null, 'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $accountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        $contract = new SiteContractSnapshot($contractId, $projectId, $ownerCompany, $contractorCompany, $termsFileVersionId, 'Active', 'Available', 'PendingApproval', 1);
        $this->mock(SiteContractSourceReader::class, function ($mock) use ($contractId, $projectId, $contract, $termsFileVersionId): void {
            $mock->shouldReceive('contractForSiteForUpdate')->times(4)->with($contractId)->andReturn($contract);
            $mock->shouldReceive('contractForSite')->once()->with($contractId)->andReturn($contract);
            $mock->shouldReceive('completedCurrentHandoverForSite')->times(4)->with($contractId, 1)->andReturn(new CompletedSiteHandoverSnapshot('99200000-0000-0000-0000-000000000001', '99200000-0000-0000-0000-000000000002', 1, 1, ['Owner', 'Contractor', 'Consultant']));
            foreach ([
                ['work' => '99300000-0000-0000-0000-000000000001', 'source' => '99400000-0000-0000-0000-000000000001', 'item' => 'BOQ-A'],
                ['work' => '99300000-0000-0000-0000-000000000001', 'source' => '99400000-0000-0000-0000-000000000002', 'item' => 'BOQ-A'],
                ['work' => '99300000-0000-0000-0000-000000000002', 'source' => '99400000-0000-0000-0000-000000000003', 'item' => 'BOQ-B'],
            ] as $item) {
                if ($item['source'] === '99400000-0000-0000-0000-000000000001') {
                    $mock->shouldReceive('workItemForSiteForUpdate')->times(4)->with($contractId, $item['work'], 1)->andReturn(new ContractWorkItemSnapshot($item['work'], $contractId, $projectId, 1, $termsFileVersionId, 'fixture:BOQ-A', 'BOQ-A', 'BOQ-A', 'Structural', 'm3', '100.000000000', null));
                }
                if ($item['source'] === '99400000-0000-0000-0000-000000000003') {
                    $mock->shouldReceive('workItemForSiteForUpdate')->once()->with($contractId, $item['work'], 1)->andReturn(new ContractWorkItemSnapshot($item['work'], $contractId, $projectId, 1, $termsFileVersionId, 'fixture:BOQ-B', 'BOQ-B', 'BOQ-B', 'Structural', 'm3', '100.000000000', null));
                }
                $mock->shouldReceive('workItemForSite')->once()->with($contractId, $item['work'], 1)->andReturn(new ContractWorkItemSnapshot($item['work'], $contractId, $projectId, 1, $termsFileVersionId, 'fixture:'.$item['item'], $item['item'], $item['item'], 'Structural', 'm3', '100.000000000', null));
            }
        });
        $this->mock(SiteAcceptedQuantityForPaymentReader::class, function ($mock) use ($contractId, $projectId, $contractorCompany): void {
            $a = $this->quantity('99500000-0000-0000-0000-000000000001', 'A', $contractId, $projectId, '99300000-0000-0000-0000-000000000001', '10.000000000', null);
            $b = $this->quantity('99500000-0000-0000-0000-000000000002', 'B', $contractId, $projectId, '99300000-0000-0000-0000-000000000001', '8.000000000', ['description' => 'Patch visible honeycombing.', 'responsibleCompanyId' => $contractorCompany, 'status' => 'open']);
            $c = $this->quantity('99500000-0000-0000-0000-000000000003', 'A', $contractId, $projectId, '99300000-0000-0000-0000-000000000002', '6.000000000', null);
            $mock->shouldReceive('listAcceptedQuantities')->once()->with($contractId, 1)->andReturn([$a, $b, $c]);
            $mock->shouldReceive('findAcceptedQuantity')->times(3)->with($contractId, '99500000-0000-0000-0000-000000000001', 1, true)->andReturn($a);
            $mock->shouldReceive('findAcceptedQuantity')->once()->with($contractId, '99500000-0000-0000-0000-000000000002', 1, true)->andReturn($b);
            $mock->shouldReceive('findAcceptedQuantity')->once()->with($contractId, '99500000-0000-0000-0000-000000000003', 1, true)->andReturn($c);
        });
        Passport::actingAs($user);
        $body = ['lines' => [
            ['acceptedQuantityId' => '99500000-0000-0000-0000-000000000001', 'acceptedQuantityBusinessVersion' => 1, 'claimedQuantity' => '4.500000000'],
            ['acceptedQuantityId' => '99500000-0000-0000-0000-000000000002', 'acceptedQuantityBusinessVersion' => 1, 'claimedQuantity' => '3.000000000'],
        ]];

        $mixedWorkItems = ['lines' => [
            ['acceptedQuantityId' => '99500000-0000-0000-0000-000000000001', 'acceptedQuantityBusinessVersion' => 1, 'claimedQuantity' => '1.000000000'],
            ['acceptedQuantityId' => '99500000-0000-0000-0000-000000000003', 'acceptedQuantityBusinessVersion' => 1, 'claimedQuantity' => '1.000000000'],
        ]];
        $this->postJson('/api/v1/contracts/'.$contractId.'/payment-ipc-claims', $mixedWorkItems, ['Idempotency-Key' => 'payment-claim-mixed-item-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'IPC_LINES_MUST_SHARE_WORK_ITEM');
        self::assertSame(0, DB::table('payment_ipc_claims')->count());
        self::assertSame(0, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());

        $this->getJson('/api/v1/contracts/'.$contractId.'/payment-ipc-claim-options')
            ->assertOk()->assertJsonCount(3, 'items')->assertJsonPath('items.0.remainingClaimableQuantity', '10.000000000')
            ->assertJsonPath('items.1.conditions.0.status', 'open')->assertJsonMissingPath('items.0.evidenceRefs')
            ->assertJsonMissingPath('items.0.objectVersionId');
        $this->postJson('/api/v1/contracts/'.$contractId.'/payment-ipc-claims', $body, ['Idempotency-Key' => 'payment-claim-exact-001'])
            ->assertCreated()->assertJsonPath('data.state', 'submitted')->assertJsonPath('data.lines.0.grade', 'A')
            ->assertJsonPath('data.lines.0.acceptedQuantity', '10.000000000')
            ->assertJsonPath('data.lines.0.claimedQuantity', '4.500000000')
            ->assertJsonPath('data.lines.0.evidenceFileVersionIds.0', '99600000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.lines.1.grade', 'B')->assertJsonPath('data.lines.1.conditions.0.status', 'open')
            ->assertJsonMissingPath('data.amount')->assertJsonMissingPath('data.paymentStatus');
        self::assertSame('4.500000000', DB::table('payment_ipc_claim_lines')->where('site_accepted_quantity_id', '99500000-0000-0000-0000-000000000001')->value('claimed_quantity'));
        self::assertSame(1, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('payments.ipc.submit', $event['payload']['transition']);
        self::assertSame('99500000-0000-0000-0000-000000000001', $event['payload']['acceptedQuantityRefs'][0]['recordId']);
        self::assertSame(['Patch visible honeycombing.'], $event['payload']['siteWarnings']);
        self::assertArrayNotHasKey('amount', $event['payload']);
        self::assertArrayNotHasKey('paymentStatus', $event['payload']);

        $overClaim = ['lines' => [
            ['acceptedQuantityId' => '99500000-0000-0000-0000-000000000001', 'acceptedQuantityBusinessVersion' => 1, 'claimedQuantity' => '5.500000001'],
        ]];
        $this->postJson('/api/v1/contracts/'.$contractId.'/payment-ipc-claims', $overClaim, ['Idempotency-Key' => 'payment-claim-over-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'CLAIM_QUANTITY_EXCEEDED');
        self::assertSame(1, DB::table('payment_ipc_claims')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());
        self::assertSame('4.500000000', DB::table('payment_ipc_claim_lines')->where('site_accepted_quantity_id', '99500000-0000-0000-0000-000000000001')->sum('claimed_quantity'));

        $this->postJson('/api/v1/contracts/'.$contractId.'/payment-ipc-claims', $body, ['Idempotency-Key' => 'payment-claim-exact-001'])
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(1, DB::table('payment_ipc_claims')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());
    }

    public function test_site_payment_source_reader_returns_only_current_linked_grade_b_facts(): void
    {
        $contractor = '93200000-0000-0000-0000-000000000001';
        $owner = '93200000-0000-0000-0000-000000000002';
        $consultant = '93200000-0000-0000-0000-000000000003';
        $project = '94200000-0000-0000-0000-000000000001';
        $contract = '95200000-0000-0000-0000-000000000001';
        $contractorAccount = '96200000-0000-0000-0000-000000000001';
        $ownerAccount = '96200000-0000-0000-0000-000000000002';
        $inspectorAccount = '96200000-0000-0000-0000-000000000003';
        $workItem = '97200000-0000-0000-0000-000000000001';
        $handover = '97300000-0000-0000-0000-000000000001';
        $handoverRevision = '97300000-0000-0000-0000-000000000002';
        $drawing = '97400000-0000-0000-0000-000000000001';
        $appointment = '97500000-0000-0000-0000-000000000001';
        $inspection = '97600000-0000-0000-0000-000000000001';
        $decision = '97700000-0000-0000-0000-000000000001';
        $quantity = '97800000-0000-0000-0000-000000000001';
        $creator = User::factory()->create();

        foreach ([[$contractor, 'Contractor'], [$owner, 'Client'], [$consultant, 'Consultant']] as [$companyId, $type]) {
            Company::query()->create(['id' => $companyId, 'label' => 'Synthetic '.$type, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        foreach ([[$contractorAccount, $contractor], [$ownerAccount, $owner], [$inspectorAccount, $consultant]] as [$accountId, $companyId]) {
            CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => 'Synthetic '.$accountId, 'status' => 'active', 'record_version' => 1]);
        }
        DB::table('projects')->insert(['id' => $project, 'label' => 'Site Source Project', 'owner_company_id' => $owner, 'creator_customer_user_id' => $creator->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => json_encode(['fixture:site-payment-source:v1'], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->insert(['id' => $contract, 'project_id' => $project, 'owner_company_id' => $owner, 'awarded_company_id' => $contractor, 'tender_package_id' => '97900000-0000-0000-0000-000000000001', 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '97900000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => '98000000-0000-0000-0000-000000000001', 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contract_work_items')->insert(['id' => $workItem, 'project_id' => $project, 'contract_id' => $contract, 'contract_business_version' => 1, 'source_file_version_id' => '98000000-0000-0000-0000-000000000001', 'source_locator' => 'fixture:boq:4', 'item_code' => 'BOQ-4', 'description' => 'Reinforced concrete', 'discipline' => 'Structural', 'unit' => 'm3', 'location' => 'Level 1', 'record_version' => 1, 'contracted_quantity' => '100.000000000', 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contract_site_handover_revisions')->insert(['id' => $handoverRevision, 'handover_id' => $handover, 'contract_id' => $contract, 'project_id' => $project, 'business_version' => 1, 'contract_business_version' => 1, 'inspection_date' => now()->toDateString(), 'effective_date' => now()->toDateString(), 'site_conditions' => 'Safe access.', 'constraints' => 'None.', 'observations' => 'Ready.', 'designated_owner_project_manager_id' => $ownerAccount, 'designated_contractor_site_manager_id' => $contractorAccount, 'created_by_customer_account_id' => $ownerAccount, 'attachment_evidence_refs' => null, 'command_id' => 'site-payment-source-handover-001', 'command_fingerprint' => str_repeat('b', 64), 'created_at' => now()]);
        DB::table('site_contractor_drawings')->insert(['id' => $drawing, 'project_id' => $project, 'contract_id' => $contract, 'contract_business_version' => 1, 'contractor_company_id' => $contractor, 'design_drawing_id' => '98100000-0000-0000-0000-000000000001', 'design_revision_id' => '98100000-0000-0000-0000-000000000002', 'design_revision_business_version' => 1, 'design_file_version_id' => '98100000-0000-0000-0000-000000000003', 'file_version_id' => '98100000-0000-0000-0000-000000000004', 'evidence_ref' => json_encode(['fileVersionId' => '98100000-0000-0000-0000-000000000004', 'owningBusinessVersion' => ['recordType' => 'shop-drawing', 'recordId' => $drawing, 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'discipline' => 'Structural', 'drawing_number' => 'S-04', 'title' => 'Foundation details', 'status' => 'approved-for-field', 'submitted_by_customer_account_id' => $contractorAccount, 'reviewed_by_customer_account_id' => $inspectorAccount, 'review_reason' => null, 'submitted_at' => now(), 'reviewed_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('execution_appointments')->insert(['id' => $appointment, 'project_id' => $project, 'contract_id' => $contract, 'company_id' => $consultant, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_inspection_requests')->insert(['id' => $inspection, 'project_id' => $project, 'contract_id' => $contract, 'contract_business_version' => 1, 'handover_id' => $handover, 'handover_revision_id' => $handoverRevision, 'handover_business_version' => 1, 'contract_work_item_id' => $workItem, 'site_contractor_drawing_id' => $drawing, 'drawing_business_version' => 1, 'location_grid' => 'A-1', 'activity' => 'Foundation concrete', 'discipline' => 'Structural', 'inspection_type' => 'work-inspection', 'state' => 'accepted', 'submitted_by_customer_account_id' => $contractorAccount, 'submitted_at' => now(), 'due_at' => null, 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_inspection_grade_ab_decisions')->insert(['id' => $decision, 'inspection_request_id' => $inspection, 'project_id' => $project, 'contract_id' => $contract, 'contract_business_version' => 1, 'contract_work_item_id' => $workItem, 'site_contractor_drawing_id' => $drawing, 'drawing_business_version' => 1, 'inspected_by_customer_account_id' => $inspectorAccount, 'consultant_company_id' => $consultant, 'execution_appointment_id' => $appointment, 'grade' => 'B', 'outcome_state' => 'accepted-with-conditions', 'reason' => 'Visible honeycombing.', 'condition_description' => 'Visible honeycombing.', 'condition_responsible_company_id' => $contractor, 'condition_status' => 'open', 'inspection_photo_evidence_refs' => json_encode([['fileVersionId' => '98200000-0000-0000-0000-000000000001', 'owningBusinessVersion' => ['recordType' => 'inspection-evidence', 'recordId' => $inspection, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR), 'inspected_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_accepted_quantities')->insert(['id' => $quantity, 'grade_ab_decision_id' => $decision, 'inspection_request_id' => $inspection, 'project_id' => $project, 'contract_id' => $contract, 'contract_business_version' => 1, 'contract_work_item_id' => $workItem, 'source_file_version_id' => '98000000-0000-0000-0000-000000000001', 'source_locator' => 'fixture:boq:4', 'contracted_quantity' => '100.000000000', 'verified_quantity' => '12.500000000', 'unit' => 'm3', 'accepted_by_customer_account_id' => $inspectorAccount, 'accepted_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now()]);

        $source = app(SiteAcceptedQuantityForPaymentReader::class)->findAcceptedQuantity($contract, $quantity, 1);
        self::assertNotNull($source);
        self::assertSame('B', $source->grade);
        self::assertSame('12.500000000', $source->acceptedQuantity);
        self::assertSame(['description' => 'Visible honeycombing.', 'responsibleCompanyId' => $contractor, 'status' => 'open'], $source->condition);
        self::assertSame(['98100000-0000-0000-0000-000000000004', '98200000-0000-0000-0000-000000000001'], array_column($source->evidenceRefs, 'fileVersionId'));
        self::assertNull(app(SiteAcceptedQuantityForPaymentReader::class)->findAcceptedQuantity($contract, $quantity, 2));
    }

    /** @param array<string, mixed>|null $condition */
    private function quantity(string $id, string $grade, string $contractId, string $projectId, string $workItemId, string $accepted, ?array $condition): SiteAcceptedQuantityForPayment
    {
        return new SiteAcceptedQuantityForPayment($id, 1, $projectId, $contractId, 1, '99700000-0000-0000-0000-000000000001', 1, '99800000-0000-0000-0000-000000000001', 1, $grade, $workItemId, $accepted, 'm3', $condition, [['fileVersionId' => '99600000-0000-0000-0000-000000000001', 'fileId' => '99600000-0000-0000-0000-000000000002', 'objectVersionId' => 'private-v1', 'checksumSha256' => str_repeat('a', 64), 'scope' => ['projectId' => $projectId, 'contractId' => $contractId], 'owningBusinessVersion' => ['recordType' => 'inspection-evidence', 'recordId' => '99700000-0000-0000-0000-000000000001', 'businessVersion' => 1]]]);
    }
}
