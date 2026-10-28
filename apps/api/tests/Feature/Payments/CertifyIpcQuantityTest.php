<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class CertifyIpcQuantityTest extends TestCase
{
    use DatabaseMigrations;

    public function test_appointed_contract_scoped_qs_reduces_a_submitted_ipc_and_an_identical_retry_replays_it(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);

        $body = [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Site measurement supports eight units.',
        ];

        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:qs-certify', $body, ['Idempotency-Key' => 'qs-certify-reduced-001'])
            ->assertCreated()
            ->assertJsonPath('data.state', 'qs-certified')
            ->assertJsonPath('data.certifiedQuantity', '8.000000000')
            ->assertJsonPath('data.reductionReason', 'Site measurement supports eight units.')
            ->assertJsonMissingPath('data.amount')
            ->assertJsonMissingPath('data.paymentStatus');

        self::assertSame('8.000000000', DB::table('payment_ipc_claim_qs_decisions')->value('certified_quantity'));
        self::assertSame('Site measurement supports eight units.', DB::table('payment_ipc_claim_qs_decisions')->value('reduction_reason'));
        self::assertSame(1, DB::table('payment_ipc_claim_qs_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-certify')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-qs-decision')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-qs-decision')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('workflow.transition.committed', $event['eventType']);
        self::assertSame(2, $event['schemaVersion']);
        self::assertEquals(['name' => 'payments-closeout', 'version' => '1.0.0'], $event['producer']);
        self::assertEquals(['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => 1], $event['source']);
        self::assertEquals(['kind' => 'workflow-transition', 'transition' => 'ipc.qs-certify', 'result' => $event['source'], 'evidenceRefs' => []], $event['payload']);
        self::assertEquals(['projectId' => 'a2000000-0000-0000-0000-000000000001', 'companyId' => 'a1000000-0000-0000-0000-000000000003', 'contractId' => $context['contractId']], $event['scope']);
        self::assertSame($event['scope']['companyId'], $event['attribution']['organisationId']);

        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:qs-certify', $body, ['Idempotency-Key' => 'qs-certify-reduced-001'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.certifiedQuantity', '8.000000000');

        self::assertSame(1, DB::table('payment_ipc_claim_qs_decisions')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_qs_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-certify')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-qs-decision')->count());
    }

    public function test_independent_appointed_re_certifies_qs_claim_and_retry_preserves_the_first_clock_origin(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity confirmed.',
        ], ['Idempotency-Key' => 're-certify-qs-first-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $body = ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1];
        $clockStartedAt = now();
        try {
            Carbon::setTestNow($clockStartedAt);
            $response = $this->postJson($this->reCommandPath($context), $body, ['Idempotency-Key' => 're-certify-clock-start-001']);
            $response
                ->assertCreated()
                ->assertJsonPath('data.state', 're-certified')
                ->assertJsonPath('data.certifiedQuantity', '8.000000000')
                ->assertJsonMissingPath('data.dueAt')
                ->assertJsonMissingPath('data.amount');
            $clockOrigin = $response->json('data.clockStartedAt');

            Carbon::setTestNow($clockStartedAt->copy()->addMinutes(20));
            $this->postJson($this->reCommandPath($context), $body, ['Idempotency-Key' => 're-certify-clock-start-001'])
                ->assertOk()
                ->assertJsonPath('data.outcome', 'historical-result')
                ->assertJsonPath('data.clockStartedAt', $clockOrigin);
        } finally {
            Carbon::setTestNow();
        }

        self::assertSame(1, DB::table('payment_ipc_claim_re_certifications')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_re_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.re-certify')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-re-certification')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-re-certification')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('workflow.transition.committed', $event['eventType']);
        self::assertSame(2, $event['schemaVersion']);
        self::assertEquals(['name' => 'payments-closeout', 'version' => '1.0.0'], $event['producer']);
        self::assertEquals(['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => 1], $event['source']);
        self::assertEquals(['kind' => 'workflow-transition', 'transition' => 'ipc.re-certify', 'result' => $event['source'], 'evidenceRefs' => []], $event['payload']);
        self::assertEquals(['projectId' => 'a2000000-0000-0000-0000-000000000001', 'companyId' => 'a1000000-0000-0000-0000-000000000003', 'contractId' => $context['contractId']], $event['scope']);
        self::assertSame($event['scope']['companyId'], $event['attribution']['organisationId']);
    }

    public function test_re_certification_requires_qs_source_current_scope_and_separate_actor_without_partial_writes(): void
    {
        $context = $this->seedSubmittedClaim();
        $body = ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1];

        Passport::actingAs($context['reUser']);
        $this->postJson($this->reCommandPath($context), $body, ['Idempotency-Key' => 're-no-qs-decision-001'])
            ->assertConflict()->assertJsonPath('error.code', 'QS_DECISION_REQUIRED');
        $this->assertNoReWrites();

        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '9.000000000'], ['Idempotency-Key' => 're-test-qs-first-001'])->assertCreated();
        $this->postJson($this->reCommandPath($context), $body, ['Idempotency-Key' => 're-same-as-qs-001'])->assertForbidden();
        $this->assertNoReWrites();

        Passport::actingAs($context['contractorUser']);
        $this->postJson($this->reCommandPath($context), $body, ['Idempotency-Key' => 're-contractor-001'])->assertForbidden();
        $this->assertNoReWrites();

        Passport::actingAs($context['reUser']);
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000004')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->postJson($this->reCommandPath($context), $body, ['Idempotency-Key' => 're-revoked-grant-001'])->assertForbidden();
        $this->assertNoReWrites();
    }

    public function test_re_queue_is_exact_pending_only_and_omits_actor_ids(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '9.000000000'], ['Idempotency-Key' => 're-queue-qs-first-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $this->getJson($this->reQueuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.claimId', $context['claimId'])
            ->assertJsonPath('data.0.certifiedQuantity', '9.000000000')
            ->assertJsonMissingPath('data.0.submittedByCustomerAccountId')
            ->assertJsonMissingPath('data.0.qsCustomerAccountId')
            ->assertJsonMissingPath('data.0.storageLocator');

        $this->postJson($this->reCommandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1], ['Idempotency-Key' => 're-queue-commit-001'])->assertCreated();
        $this->getJson($this->reQueuePath($context))->assertOk()->assertExactJson(['data' => []]);
        $this->getJson('/api/v1/contracts/a3000000-0000-0000-0000-000000000099/payment-ipc-claims/re-queue')->assertNotFound();
    }

    public function test_qs_and_re_queues_preserve_an_open_grade_b_condition_without_blocking_certification(): void
    {
        $condition = [
            'description' => 'Repair the exposed starter bars before the next pour.',
            'responsibleCompanyId' => 'a1000000-0000-0000-0000-000000000001',
            'status' => 'open',
        ];
        $context = $this->seedSubmittedClaim($condition);

        Passport::actingAs($context['qsUser']);
        $this->getJson($this->queuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.conditions.0', $condition)
            ->assertJsonMissingPath('data.0.lines.0.storageLocator');

        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
        ], ['Idempotency-Key' => 'qs-grade-b-condition-visible-001'])
            ->assertCreated()
            ->assertJsonPath('data.state', 'qs-certified');

        Passport::actingAs($context['reUser']);
        $this->getJson($this->reQueuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.conditions.0', $condition)
            ->assertJsonMissingPath('data.0.lines.0.storageLocator');

        $this->postJson($this->reCommandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
        ], ['Idempotency-Key' => 're-grade-b-condition-visible-001'])
            ->assertCreated()
            ->assertJsonPath('data.state', 're-certified');
    }

    public function test_qs_command_rejects_wrong_actor_scope_appointment_target_quantity_and_unexplained_reduction_without_writes(): void
    {
        $context = $this->seedSubmittedClaim();
        $body = ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '8.000000000', 'reductionReason' => 'Measured reduction.'];

        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '9.000000000', 'reductionReason' => null], ['Idempotency-Key' => 'qs-null-reduction-reason-001'])
            ->assertBadRequest()->assertJsonPath('error.code', 'VALIDATION_FAILED');
        $this->assertNoQsWrites();

        Passport::actingAs($context['contractorUser']);
        $this->postJson($this->commandPath($context), $body, ['Idempotency-Key' => 'qs-separation-001'])->assertForbidden();
        $this->assertNoQsWrites();

        Passport::actingAs($context['qsUser']);
        DB::table('scoped_access_grants')->where('id', $context['grantId'])->update(['scope_contract_id' => 'a3000000-0000-0000-0000-000000000099']);
        $this->postJson($this->commandPath($context), $body, ['Idempotency-Key' => 'qs-wrong-scope-001'])->assertForbidden();
        $this->assertNoQsWrites();
        DB::table('scoped_access_grants')->where('id', $context['grantId'])->update(['scope_contract_id' => $context['contractId']]);

        DB::table('execution_appointments')->where('contract_id', $context['contractId'])->update(['status' => 'revoked']);
        $this->postJson($this->commandPath($context), $body, ['Idempotency-Key' => 'qs-revoked-appointment-001'])->assertForbidden();
        $this->assertNoQsWrites();
        DB::table('execution_appointments')->where('contract_id', $context['contractId'])->update(['status' => 'active']);

        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 2, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '8.000000000', 'reductionReason' => 'Measured reduction.'], ['Idempotency-Key' => 'qs-stale-target-001'])
            ->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertNoQsWrites();

        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 2, 'qsQuantity' => '8.000000000', 'reductionReason' => 'Measured reduction.'], ['Idempotency-Key' => 'qs-stale-concurrency-001'])
            ->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertNoQsWrites();

        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '9.000000001', 'reductionReason' => 'Measured reduction.'], ['Idempotency-Key' => 'qs-over-certify-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'QS_QUANTITY_EXCEEDED');
        $this->assertNoQsWrites();

        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '8.000000000'], ['Idempotency-Key' => 'qs-unexplained-reduction-001'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'QS_REDUCTION_REASON_REQUIRED');
        $this->assertNoQsWrites();
    }

    public function test_full_quantity_certification_accepts_no_reason_and_outbox_failure_rolls_back_all_qs_writes(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $body = ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '9.000000000'];

        DB::unprepared("CREATE TRIGGER payment_qs_test_outbox_abort BEFORE INSERT ON outbox_messages FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'test outbox abort'");
        try {
            $this->postJson($this->commandPath($context), $body, ['Idempotency-Key' => 'qs-atomic-rollback-001'])->assertStatus(500);
        } finally {
            DB::unprepared('DROP TRIGGER IF EXISTS payment_qs_test_outbox_abort');
        }
        $this->assertNoQsWrites();

        $this->postJson($this->commandPath($context), $body, ['Idempotency-Key' => 'qs-full-quantity-001'])
            ->assertCreated()
            ->assertJsonPath('data.certifiedQuantity', '9.000000000')
            ->assertJsonPath('data.reductionReason', null);
        self::assertSame(1, DB::table('payment_ipc_claim_qs_decisions')->count());
    }

    public function test_qs_decision_requires_the_current_completed_three_party_handover(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        DB::table('contracts')->where('id', $context['contractId'])->update(['required_handover_ref' => null]);

        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
        ], ['Idempotency-Key' => 'qs-handover-required-001'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->assertNoQsWrites();
    }

    public function test_appointed_qs_lists_only_the_exact_contracts_pending_submitted_quantity_claims(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);

        $this->getJson($this->queuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.claimId', $context['claimId'])
            ->assertJsonPath('data.0.businessVersion', 1)
            ->assertJsonPath('data.0.concurrencyVersion', 1)
            ->assertJsonPath('data.0.submittedQuantity', '9.000000000')
            ->assertJsonPath('data.0.lines.0.workItemId', 'ae000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.0.lines.0.unit', 'm3')
            ->assertJsonPath('data.0.lines.0.submittedQuantity', '9.000000000')
            ->assertJsonMissingPath('data.0.contractorCompanyId')
            ->assertJsonMissingPath('data.0.submittedByCustomerAccountId')
            ->assertJsonMissingPath('data.0.lines.0.evidenceRefs')
            ->assertJsonMissingPath('data.0.lines.0.storageLocator');
    }

    public function test_qs_queue_denies_a_revoked_contract_grant_or_execution_appointment(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);

        DB::table('scoped_access_grants')->where('id', $context['grantId'])->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($this->queuePath($context))->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        DB::table('scoped_access_grants')->where('id', $context['grantId'])->update(['status' => 'active', 'revoked_at' => null]);
        DB::table('execution_appointments')->where('contract_id', $context['contractId'])->update(['status' => 'revoked']);
        $this->getJson($this->queuePath($context))->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
    }

    public function test_qs_queue_requires_the_current_completed_handover_and_does_not_disclose_another_contract(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);

        $this->getJson('/api/v1/contracts/a3000000-0000-0000-0000-000000000099/payment-ipc-claims/qs-queue')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'NOT_FOUND');

        DB::table('contracts')->where('id', $context['contractId'])->update(['required_handover_ref' => null]);
        $this->getJson($this->queuePath($context))->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
    }

    public function test_qs_queue_excludes_a_claim_after_its_qs_decision_is_committed(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);

        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
        ], ['Idempotency-Key' => 'qs-queue-exclusion-001'])->assertCreated();

        $this->getJson($this->queuePath($context))->assertOk()->assertExactJson(['data' => []]);
    }

    /**
     * @param  null|array{description:string,responsibleCompanyId:string,status:'open'}  $conditionSnapshot
     * @return array{contractId:string,claimId:string,contractorUser:User,qsUser:User,reUser:User,grantId:string}
     */
    private function seedSubmittedClaim(?array $conditionSnapshot = null): array
    {
        $contractorCompanyId = 'a1000000-0000-0000-0000-000000000001';
        $ownerCompanyId = 'a1000000-0000-0000-0000-000000000002';
        $consultantCompanyId = 'a1000000-0000-0000-0000-000000000003';
        $projectId = 'a2000000-0000-0000-0000-000000000001';
        $contractId = 'a3000000-0000-0000-0000-000000000001';
        $claimId = 'a4000000-0000-0000-0000-000000000001';
        $contractorAccountId = 'a5000000-0000-0000-0000-000000000001';
        $qsAccountId = 'a5000000-0000-0000-0000-000000000002';
        $ownerPmAccountId = 'a5000000-0000-0000-0000-000000000003';
        $handoverId = 'af000000-0000-0000-0000-000000000001';
        $handoverRevisionId = 'af000000-0000-0000-0000-000000000002';
        $contractorUser = User::factory()->create();
        $qsUser = User::factory()->create();
        $reUser = User::factory()->create();

        foreach ([[$contractorCompanyId, 'Contractor'], [$ownerCompanyId, 'Client'], [$consultantCompanyId, 'Consultant']] as [$companyId, $type]) {
            Company::query()->create(['id' => $companyId, 'label' => 'Synthetic '.$type, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        CustomerAccount::query()->create(['id' => $contractorAccountId, 'company_id' => $contractorCompanyId, 'label' => 'Contractor submitter', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $qsAccountId, 'company_id' => $consultantCompanyId, 'label' => 'Appointed QS', 'status' => 'active', 'record_version' => 1]);
        $reAccountId = 'a5000000-0000-0000-0000-000000000004';
        CustomerAccount::query()->create(['id' => $reAccountId, 'company_id' => $consultantCompanyId, 'label' => 'Appointed Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $ownerPmAccountId, 'company_id' => $ownerCompanyId, 'label' => 'Owner project manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $contractorAccountId, 'user_id' => $contractorUser->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $qsAccountId, 'user_id' => $qsUser->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $reAccountId, 'user_id' => $reUser->id]);

        DB::table('projects')->insert(['id' => $projectId, 'label' => 'Synthetic QS Project', 'owner_company_id' => $ownerCompanyId, 'creator_customer_user_id' => $qsUser->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => json_encode(['fixture:qs-certification:v1'], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->insert(['id' => $contractId, 'project_id' => $projectId, 'owner_company_id' => $ownerCompanyId, 'awarded_company_id' => $contractorCompanyId, 'tender_package_id' => 'a6000000-0000-0000-0000-000000000001', 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'a6000000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => 'a7000000-0000-0000-0000-000000000001', 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => $handoverId, 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contract_site_handover_revisions')->insert(['id' => $handoverRevisionId, 'handover_id' => $handoverId, 'contract_id' => $contractId, 'project_id' => $projectId, 'business_version' => 1, 'contract_business_version' => 1, 'inspection_date' => now()->toDateString(), 'effective_date' => now()->toDateString(), 'site_conditions' => 'Synthetic completed handover.', 'constraints' => 'None.', 'observations' => 'None.', 'designated_owner_project_manager_id' => $ownerPmAccountId, 'designated_contractor_site_manager_id' => $contractorAccountId, 'created_by_customer_account_id' => $ownerPmAccountId, 'attachment_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'command_id' => 'qs-handover-seed-001', 'command_fingerprint' => str_repeat('0', 64), 'created_at' => now()]);
        foreach ([
            ['b1000000-0000-0000-0000-000000000001', $contractorAccountId, $contractorCompanyId, 'contractor-site-manager'],
            ['b1000000-0000-0000-0000-000000000002', $qsAccountId, $consultantCompanyId, 'execution-resident-engineer'],
            ['b1000000-0000-0000-0000-000000000003', $ownerPmAccountId, $ownerCompanyId, 'owner-project-manager'],
        ] as [$signatureId, $actorAccountId, $companyId, $role]) {
            DB::table('contract_site_handover_signatures')->insert(['id' => $signatureId, 'handover_revision_id' => $handoverRevisionId, 'handover_business_version' => 1, 'actor_customer_account_id' => $actorAccountId, 'company_id' => $companyId, 'role_id' => $role, 'recorded_at' => now(), 'command_id' => 'qs-handover-signature-'.$role, 'command_fingerprint' => str_repeat('0', 64), 'created_at' => now(), 'updated_at' => now()]);
        }
        DB::table('execution_appointments')->insert(['id' => 'a8000000-0000-0000-0000-000000000001', 'project_id' => $projectId, 'contract_id' => $contractId, 'company_id' => $consultantCompanyId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $grantId = 'a9000000-0000-0000-0000-000000000001';
        ScopedAccessGrant::query()->create(['id' => $grantId, 'customer_account_id' => $qsAccountId, 'company_id' => $consultantCompanyId, 'role_id' => 'execution-quantity-surveyor', 'permission_ids' => ['payments.ipc.qs-certify'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $projectId, 'scope_tender_id' => null, 'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $qsAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        ScopedAccessGrant::query()->create(['id' => 'a9000000-0000-0000-0000-000000000004', 'customer_account_id' => $reAccountId, 'company_id' => $consultantCompanyId, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['payments.ipc.re-certify'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['qs-certified']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $projectId, 'scope_tender_id' => null, 'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $ownerPmAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        DB::table('payment_ipc_claims')->insert(['id' => $claimId, 'project_id' => $projectId, 'contract_id' => $contractId, 'contract_business_version' => 1, 'contractor_company_id' => $contractorCompanyId, 'submitted_by_customer_account_id' => $contractorAccountId, 'state' => 'submitted', 'business_version' => 1, 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_ipc_claim_lines')->insert(['id' => 'aa000000-0000-0000-0000-000000000001', 'claim_id' => $claimId, 'site_accepted_quantity_id' => 'ab000000-0000-0000-0000-000000000001', 'site_quantity_business_version' => 1, 'site_grade_decision_id' => 'ac000000-0000-0000-0000-000000000001', 'site_grade' => $conditionSnapshot === null ? 'A' : 'B', 'site_inspection_request_id' => 'ad000000-0000-0000-0000-000000000001', 'contract_work_item_id' => 'ae000000-0000-0000-0000-000000000001', 'contract_business_version' => 1, 'accepted_quantity' => '9.000000000', 'claimed_quantity' => '9.000000000', 'unit' => 'm3', 'condition_snapshot' => $conditionSnapshot === null ? null : json_encode($conditionSnapshot, JSON_THROW_ON_ERROR), 'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);

        return compact('contractId', 'claimId', 'contractorUser', 'qsUser', 'reUser', 'grantId');
    }

    /** @param array{contractId:string,claimId:string} $context */
    private function commandPath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:qs-certify';
    }

    /** @param array{contractId:string} $context */
    private function queuePath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/qs-queue';
    }

    /** @param array{contractId:string} $context */
    private function reQueuePath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/re-queue';
    }

    /** @param array{contractId:string,claimId:string} $context */
    private function reCommandPath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:re-certify';
    }

    private function assertNoQsWrites(): void
    {
        self::assertSame(0, DB::table('payment_ipc_claim_qs_decisions')->count());
        self::assertSame(0, DB::table('payment_ipc_claim_qs_commands')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-certify')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-qs-decision')->count());
    }

    private function assertNoReWrites(): void
    {
        self::assertSame(0, DB::table('payment_ipc_claim_re_certifications')->count());
        self::assertSame(0, DB::table('payment_ipc_claim_re_commands')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.re-certify')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-re-certification')->count());
    }
}
