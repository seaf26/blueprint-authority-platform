<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\Payments\Services\IpcMoneyPreview;
use App\Modules\Payments\Services\PaymentVariationOrderDecisionNoticeResolver;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use App\Modules\Site\DTOs\SiteAcceptedQuantityForPayment;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class CertifyIpcQuantityTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    public function test_contractor_claim_history_read_fixture_excludes_another_company_under_the_same_contract(): void
    {
        $context = $this->seedSubmittedClaim();
        $otherCompanyId = 'a1000000-0000-0000-0000-000000000004';
        $otherAccountId = 'a5000000-0000-0000-0000-000000000007';
        $otherClaimId = 'a4000000-0000-0000-0000-000000000099';

        Company::query()->create([
            'id' => $otherCompanyId,
            'label' => 'Synthetic other bidder',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => $otherAccountId,
            'company_id' => $otherCompanyId,
            'label' => 'Synthetic other bidder account',
            'status' => 'active',
            'record_version' => 1,
        ]);
        DB::table('payment_ipc_claims')->insert([
            'id' => $otherClaimId,
            'project_id' => 'a2000000-0000-0000-0000-000000000001',
            'contract_id' => $context['contractId'],
            'contract_business_version' => 1,
            'contractor_company_id' => $otherCompanyId,
            'submitted_by_customer_account_id' => $otherAccountId,
            'state' => 'submitted',
            'business_version' => 1,
            'submitted_at' => now()->addSecond(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('payment_ipc_claim_lines')->insert([
            'id' => 'aa000000-0000-0000-0000-000000000099',
            'claim_id' => $otherClaimId,
            'site_accepted_quantity_id' => 'ab000000-0000-0000-0000-000000000099',
            'site_quantity_business_version' => 1,
            'site_grade_decision_id' => 'ac000000-0000-0000-0000-000000000099',
            'site_grade' => 'A',
            'site_inspection_request_id' => 'ad000000-0000-0000-0000-000000000099',
            'contract_work_item_id' => 'ae000000-0000-0000-0000-000000000001',
            'contract_business_version' => 1,
            'accepted_quantity' => '2.000000000',
            'claimed_quantity' => '2.000000000',
            'unit' => 'm3',
            'condition_snapshot' => null,
            'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Passport::actingAs($context['contractorUser']);
        $response = $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/contractor-history')->assertOk();

        self::assertSame(
            [$context['claimId']],
            array_map(static fn (array $item): string => $item['claimRef']['recordId'], $response->json('data.items')),
        );
        self::assertStringNotContainsString($otherClaimId, $response->getContent());
        self::assertStringNotContainsString('paymentStatus', $response->getContent());
        self::assertStringNotContainsString('bankEvidence', $response->getContent());
    }

    public function test_payment_due_date_is_unavailable_until_the_owner_instruction_exists_and_needs_a_session(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        $url = '/api/v1/contracts/'.$context['contractId'].'/ipc-versions/'.$context['claimId'].'/payment-due-date';

        // The due date follows the payment position, which only exists once the Owner has locked the instruction.
        DB::table('contracts')->where('id', $context['contractId'])->update(['payment_period_days' => 30]);
        Passport::actingAs($context['ownerUser']);
        $this->getJson($url)->assertNotFound()->assertJsonPath('error.code', 'NOT_FOUND');
        Passport::actingAs($context['contractorUser']);
        $this->getJson($url)->assertNotFound();
        self::assertNotNull(IpcMoneyPreview::dueDate((string) DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $context['claimId'])->value('clock_started_at'), 30));

        $this->app['auth']->forgetGuards();
        $this->getJson($url)->assertUnauthorized();
    }

    public function test_rival_with_persisted_exact_contract_read_grant_cannot_download_pinned_ipc_payment_evidence(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        Passport::actingAs($context['ownerUser']);
        $payableUpload = $this->post(
            '/api/v1/contracts/'.$context['contractId'].'/ipc-versions/'.$context['claimId'].'/evidence/approved-payable',
            [
                'businessVersion' => 1,
                'expectedConcurrencyVersion' => 1,
                'file' => UploadedFile::fake()->createWithContent('synthetic-approved-payable.pdf', '%PDF-1.7 synthetic Owner-approved payable evidence.'),
            ],
            ['Idempotency-Key' => 'c1000000-0000-4000-8000-000000000401'],
        )->assertCreated();
        $payableEvidenceFileVersionId = (string) $payableUpload->json('data.fileVersionId');

        $ownerCommand = $this->ownerCommand($context, 'c2000000-0000-4000-8000-000000000401', 'pl04-owner-approve-payable');
        $ownerCommand['command']['approvedPayableMinor'] = 10000;
        $ownerCommand['command']['approvedPayableCurrency'] = 'EGP';
        $ownerCommand['command']['approvedPayableEvidenceFileVersionId'] = $payableEvidenceFileVersionId;
        $this->postJson($this->ownerCommandPath($context), $ownerCommand)
            ->assertAccepted()
            ->assertJsonPath('data.paymentAvailability.status', 'Available');

        DB::table('scoped_access_grants')->where('id', $context['financeGrantId'])->update([
            'permission_ids' => json_encode(['ipc.owner-approve', 'payment.installment.verify'], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['OwnerApproved']], JSON_THROW_ON_ERROR),
        ]);
        $financeGrant = DB::table('scoped_access_grants')->where('id', $context['financeGrantId'])->first();
        self::assertNotNull($financeGrant);
        self::assertSame(['ipc.owner-approve', 'payment.installment.verify'], json_decode((string) $financeGrant->permission_ids, true, 512, JSON_THROW_ON_ERROR));
        self::assertSame(
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['OwnerApproved']],
            json_decode((string) $financeGrant->restrictions, true, 512, JSON_THROW_ON_ERROR),
        );
        Passport::actingAs($context['financeUser']);
        $transferUpload = $this->post(
            '/api/v1/contracts/'.$context['contractId'].'/ipc-versions/'.$context['claimId'].'/evidence/payment-transfer',
            [
                'businessVersion' => 1,
                'expectedConcurrencyVersion' => 1,
                'file' => UploadedFile::fake()->createWithContent('synthetic-payment-transfer.pdf', '%PDF-1.7 Synthetic pinned IPC payment transfer evidence.'),
            ],
            ['Idempotency-Key' => 'c3000000-0000-4000-8000-000000000401'],
        )->assertCreated();
        $fileVersionId = (string) $transferUpload->json('data.fileVersionId');
        $bytes = '%PDF-1.7 Synthetic pinned IPC payment transfer evidence.';
        $fileMetadata = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($fileMetadata);
        $fileId = (string) $fileMetadata->file_id;
        $objectVersionId = (string) $fileMetadata->object_version_id;
        $checksum = (string) $fileMetadata->checksum_sha256;

        $transferredAt = now()->toIso8601String();
        $this->postJson(
            '/api/v1/contracts/'.$context['contractId'].'/ipc-versions/'.$context['claimId'].'/commands/record-verified-payment',
            ['command' => [
                'commandId' => 'c4000000-0000-4000-8000-000000000401',
                'commandType' => 'ipc.payment-record',
                'target' => ['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => 1],
                'expectedConcurrencyVersion' => 1,
                'retryKey' => 'pl04-record-payment-installment',
                'transferReference' => 'SYNTHETIC-TRANSFER-PL04',
                'verifiedTransferId' => 'c5000000-0000-4000-8000-000000000401',
                'amountMinor' => 1000,
                'currency' => 'EGP',
                'transferredAt' => $transferredAt,
                'evidenceFileVersionIds' => [$fileVersionId],
                'businessVersion' => ['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => 1],
            ]],
        )->assertAccepted()->assertJsonPath('data.outcome', 'committed');
        $instructionId = (string) DB::table('payment_ipc_claim_owner_instructions')->where('claim_id', $context['claimId'])->value('id');

        $rivalCompanyId = 'a1000000-0000-0000-0000-000000000041';
        $rivalAccountId = 'a5000000-0000-0000-0000-000000000041';
        $rivalUser = User::factory()->create();
        Company::query()->create([
            'id' => $rivalCompanyId,
            'label' => 'Synthetic rival Contractor',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'label' => 'Synthetic rival Contractor account',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => $rivalAccountId,
            'user_id' => $rivalUser->id,
        ]);
        $grantId = 'b1100000-0000-0000-0000-000000000041';
        ScopedAccessGrant::query()->create([
            'id' => $grantId,
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        self::assertDatabaseHas('payment_ipc_claim_installments', [
            'claim_id' => $context['claimId'],
            'claim_business_version' => 1,
            'evidence_file_version_ids' => json_encode([$fileVersionId], JSON_THROW_ON_ERROR),
        ]);
        self::assertDatabaseHas('payment_ipc_claim_approved_payables', [
            'instruction_id' => $instructionId,
            'claim_id' => $context['claimId'],
            'claim_business_version' => 1,
            'amount_minor' => 10000,
            'currency' => 'EGP',
            'evidence_file_version_id' => $payableEvidenceFileVersionId,
            'owner_customer_account_id' => $context['ownerAccountId'],
        ]);
        self::assertDatabaseHas('scoped_access_grants', [
            'id' => $grantId,
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'scope_kind' => 'contract',
            'scope_project_id' => $context['projectId'],
            'scope_contract_id' => $context['contractId'],
            'status' => 'active',
        ]);
        self::assertTrue(app(ScopedAccessPolicy::class)->allows(new ScopedAccessRequest(
            $rivalAccountId,
            'contract.read',
            ScopedGrantScope::contract($context['projectId'], $context['contractId']),
            AppointmentRequirement::None,
            now(),
            phase: 'Contracts',
            recordState: 'Active',
        )));

        $auditActions = [
            'payments.ipc-payment-evidence.download.started',
            'payments.ipc-payment-evidence.download.completed',
        ];
        $auditCount = DB::table('payment_ipc_audits')->whereIn('action', $auditActions)->count();
        $snapshotRows = static fn (string $table, string $column, string $value): array => array_map(
            static fn (object $row): array => (array) $row,
            DB::table($table)->where($column, $value)->orderBy('id')->get()->all(),
        );
        $businessStateBeforeDeniedDownload = [
            'claim' => $snapshotRows('payment_ipc_claims', 'id', $context['claimId']),
            'ownerInstruction' => $snapshotRows('payment_ipc_claim_owner_instructions', 'claim_id', $context['claimId']),
            'approvedPayable' => $snapshotRows('payment_ipc_claim_approved_payables', 'claim_id', $context['claimId']),
            'installment' => $snapshotRows('payment_ipc_claim_installments', 'claim_id', $context['claimId']),
        ];
        Passport::actingAs($rivalUser);
        $denied = $this->get('/api/v1/contracts/'.$context['contractId'].'/ipc-versions/'.$context['claimId'].'/evidence/payment-transfer/'.$fileVersionId)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_PAYMENT_EVIDENCE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.filename')
            ->assertJsonMissingPath('error.file_id')
            ->assertJsonMissingPath('error.media_type')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.checksum_sha256')
            ->assertJsonMissingPath('error.storage_locator');

        foreach ([$bytes, $fileVersionId, $fileId, 'synthetic-payment-transfer.pdf', $objectVersionId, $checksum] as $privateValue) {
            self::assertStringNotContainsString($privateValue, $denied->getContent());
        }
        self::assertNull($denied->headers->get('Content-Disposition'));
        self::assertNull($denied->headers->get('Content-Length'));
        self::assertNotSame('application/octet-stream', $denied->headers->get('Content-Type'));
        self::assertSame($auditCount, DB::table('payment_ipc_audits')->whereIn('action', $auditActions)->count());
        self::assertSame($businessStateBeforeDeniedDownload, [
            'claim' => $snapshotRows('payment_ipc_claims', 'id', $context['claimId']),
            'ownerInstruction' => $snapshotRows('payment_ipc_claim_owner_instructions', 'claim_id', $context['claimId']),
            'approvedPayable' => $snapshotRows('payment_ipc_claim_approved_payables', 'claim_id', $context['claimId']),
            'installment' => $snapshotRows('payment_ipc_claim_installments', 'claim_id', $context['claimId']),
        ]);
    }

    public function test_re_can_return_to_qs_with_immutable_comments_then_contractor_submits_a_linked_revision_for_review_again(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
        ], ['Idempotency-Key' => 're-return-qs-certify-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $returnBody = [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'comments' => 'Please reconcile the measured quantity with the submitted site record.',
        ];
        $returnReceipt = $this->postJson($this->reReturnPath($context), $returnBody, ['Idempotency-Key' => 're-return-to-qs-001'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'returned-to-qs')
            ->assertJsonPath('data.comments', $returnBody['comments'])
            ->assertJsonPath('data.target.businessVersion', 1)
            ->assertJsonStructure(['data' => ['reference' => ['recordId'], 'qsDecisionId', 'returnedAt', 'eventId']]);
        $returnId = (string) $returnReceipt->json('data.reference.recordId');
        $notice = DB::table('project_notifications')->where('source_type', 'payments.ipc.re-return')->where('source_record_id', $returnId)->first();
        self::assertNotNull($notice);
        self::assertSame($context['qsAccountId'], $notice->recipient_customer_account_id);
        self::assertSame($returnReceipt->json('data.eventId'), $notice->source_event_id);
        self::assertSame(1, DB::table('project_notifications')->where('source_event_id', $returnReceipt->json('data.eventId'))->count());
        Passport::actingAs($context['qsUser']);
        $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.code', 'payment-ipc-returned-to-qs')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.$context['projectId'].'/contracts/'.$context['contractId'].'/payments#ipc-claim-'.$context['claimId'])
            ->assertJsonMissingPath('data.items.0.comments');
        Passport::actingAs($context['reUser']);
        $this->postJson($this->reReturnPath($context), $returnBody, ['Idempotency-Key' => 're-return-to-qs-001'])
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.reference.recordId', $returnReceipt->json('data.reference.recordId'))
            ->assertJsonPath('data.eventId', $returnReceipt->json('data.eventId'));

        ScopedAccessGrant::query()->whereKey('a9000000-0000-0000-0000-000000000004')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => [],
        ]);
        $this->postJson($this->reReturnPath($context), $returnBody, ['Idempotency-Key' => 're-return-to-qs-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(1, DB::table('payment_ipc_claim_re_returns')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_re_return_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.re-return-to-qs')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-re-return')->count());
        ScopedAccessGrant::query()->whereKey('a9000000-0000-0000-0000-000000000004')->update([
            'status' => 'active', 'revoked_at' => null, 'permission_ids' => ['payments.ipc.re-certify'],
        ]);

        self::assertSame(1, DB::table('payment_ipc_claim_re_returns')->count());
        self::assertSame(0, DB::table('payment_ipc_claim_re_certifications')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_re_return_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.re-return-to-qs')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-re-return')->count());
        $this->postJson($this->reCommandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1], ['Idempotency-Key' => 're-return-after-return-denied'])
            ->assertStatus(409);
        $this->postJson($this->reReturnPath($context), [...$returnBody, 'comments' => 'Changed return comments for the same retry key.'], ['Idempotency-Key' => 're-return-to-qs-001'])
            ->assertStatus(409);

        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000007',
            'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'],
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['payments.ipc.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => 'a2000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $context['contractorAccountId'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $source = new SiteAcceptedQuantityForPayment(
            'ab000000-0000-0000-0000-000000000001', 1, 'a2000000-0000-0000-0000-000000000001',
            $context['contractId'], 1, 'ad000000-0000-0000-0000-000000000001', 1,
            'ac000000-0000-0000-0000-000000000001', 1, 'A', 'ae000000-0000-0000-0000-000000000001',
            '9.000000000', 'm3', null, [['fileVersionId' => 'af000000-0000-0000-0000-000000000099']],
        );
        $this->mock(SiteAcceptedQuantityForPaymentReader::class, function ($mock) use ($context, $source): void {
            $mock->shouldReceive('findAcceptedQuantity')->times(4)
                ->with($context['contractId'], 'ab000000-0000-0000-0000-000000000001', 1, true)
                ->andReturn($source);
        });

        Passport::actingAs($context['contractorUser']);
        $firstRevisionLines = [[
            'acceptedQuantityId' => 'ab000000-0000-0000-0000-000000000001',
            'acceptedQuantityBusinessVersion' => 1,
            'claimedQuantity' => '8.000000000',
        ]];
        $draft = $this->putJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claim-drafts/ae000000-0000-0000-0000-000000000001', [
            'expectedVersion' => 0,
            'lines' => $firstRevisionLines,
        ], ['Idempotency-Key' => 're-return-revision-draft-001'])->assertCreated();
        $draftLink = ['draftId' => $draft->json('data.draftId'), 'draftBusinessVersion' => 1];
        $revision = $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims', [
            ...$draftLink,
            'revisesClaimId' => $context['claimId'],
            'expectedRevisionBusinessVersion' => 1,
            'lines' => $firstRevisionLines,
        ], ['Idempotency-Key' => 're-return-revised-claim-001'])
            ->assertCreated()
            ->assertJsonPath('data.reference.businessVersion', 2)
            ->assertJsonPath('data.revisedFrom.recordId', $context['claimId'])
            ->assertJsonPath('data.revisedFrom.businessVersion', 1);
        $revisedClaimId = (string) $revision->json('data.reference.recordId');
        self::assertSame($context['claimId'], DB::table('payment_ipc_claims')->where('id', $revisedClaimId)->value('revision_of_claim_id'));
        self::assertSame(2, DB::table('payment_ipc_claims')->where('id', $revisedClaimId)->value('business_version'));
        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims', [
            ...$draftLink,
            'revisesClaimId' => $context['claimId'], 'expectedRevisionBusinessVersion' => 1,
            'lines' => $firstRevisionLines,
        ], ['Idempotency-Key' => 're-return-duplicate-correction-002'])->assertStatus(409);

        $history = $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/contractor-history')->assertOk();
        $historyItems = $history->json('data.items');
        $returnedItem = collect($historyItems)->firstWhere('claimRef.recordId', $context['claimId']);
        $revisionItem = collect($historyItems)->firstWhere('claimRef.recordId', $revisedClaimId);
        self::assertNotNull($returnedItem);
        self::assertNotNull($revisionItem);
        self::assertSame('returned-to-qs', $returnedItem['stage']);
        self::assertSame($returnBody['comments'], $returnedItem['reReturn']['comments']);
        self::assertSame($revisedClaimId, $returnedItem['supersededBy']['recordId']);
        self::assertSame($context['claimId'], $revisionItem['revisionOf']['recordId']);
        self::assertSame(1, $revisionItem['revisionOf']['businessVersion']);

        Passport::actingAs($context['qsUser']);
        $this->getJson($this->queuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.claimId', $revisedClaimId)
            ->assertJsonPath('data.0.businessVersion', 2)
            ->assertJsonPath('data.0.revisionContext.previousClaimId', $context['claimId'])
            ->assertJsonPath('data.0.revisionContext.returnComments', $returnBody['comments']);
        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$revisedClaimId.'/commands:qs-certify', [
            'expectedBusinessVersion' => 2,
            'expectedConcurrencyVersion' => 2,
            'qsQuantity' => '8.000000000',
        ], ['Idempotency-Key' => 're-return-revised-qs-001'])->assertCreated();

        $secondReturnBody = [
            'expectedBusinessVersion' => 2,
            'expectedConcurrencyVersion' => 2,
            'comments' => 'Please correct the quantity against the latest QS measurement.',
        ];
        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$revisedClaimId.'/commands:return-to-qs', $secondReturnBody, ['Idempotency-Key' => 're-return-to-qs-second-001'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'returned-to-qs')
            ->assertJsonPath('data.target.businessVersion', 2)
            ->assertJsonPath('data.comments', $secondReturnBody['comments']);

        $secondRevisionLines = [[
            'acceptedQuantityId' => 'ab000000-0000-0000-0000-000000000001',
            'acceptedQuantityBusinessVersion' => 1,
            'claimedQuantity' => '7.000000000',
        ]];
        // The submitted draft is not listed to the Contractor, so the screen starts the next draft from version 0.
        self::assertSame([], $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claim-drafts')->assertOk()->json('data.items'));
        $secondDraftBody = ['expectedVersion' => 0, 'lines' => $secondRevisionLines];
        $secondDraft = $this->putJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claim-drafts/ae000000-0000-0000-0000-000000000001', $secondDraftBody, ['Idempotency-Key' => 're-return-revision-draft-002'])
            ->assertCreated()
            ->assertJsonPath('data.businessVersion', 3);
        $this->putJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claim-drafts/ae000000-0000-0000-0000-000000000001', $secondDraftBody, ['Idempotency-Key' => 're-return-revision-draft-002'])
            ->assertOk()
            ->assertJsonPath('data.businessVersion', 3);
        $secondDraftLink = ['draftId' => $secondDraft->json('data.draftId'), 'draftBusinessVersion' => 3];
        $secondRevision = $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims', [
            ...$secondDraftLink,
            'revisesClaimId' => $revisedClaimId,
            'expectedRevisionBusinessVersion' => 2,
            'lines' => $secondRevisionLines,
        ], ['Idempotency-Key' => 're-return-second-correction-001'])
            ->assertCreated()
            ->assertJsonPath('data.reference.businessVersion', 3)
            ->assertJsonPath('data.revisedFrom.recordId', $revisedClaimId)
            ->assertJsonPath('data.revisedFrom.businessVersion', 2);
        $secondRevisedClaimId = (string) $secondRevision->json('data.reference.recordId');

        Passport::actingAs($context['qsUser']);
        $this->getJson($this->queuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.claimId', $secondRevisedClaimId)
            ->assertJsonPath('data.0.businessVersion', 3)
            ->assertJsonPath('data.0.revisionContext.previousClaimId', $revisedClaimId)
            ->assertJsonPath('data.0.revisionContext.returnComments', $secondReturnBody['comments']);
        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$secondRevisedClaimId.'/commands:qs-certify', [
            'expectedBusinessVersion' => 3,
            'expectedConcurrencyVersion' => 3,
            'qsQuantity' => '7.000000000',
        ], ['Idempotency-Key' => 're-return-second-qs-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$secondRevisedClaimId.'/commands:re-certify', [
            'expectedBusinessVersion' => 3,
            'expectedConcurrencyVersion' => 3,
        ], ['Idempotency-Key' => 're-return-second-re-001'])->assertCreated()->assertJsonPath('data.state', 're-certified');

        Passport::actingAs($context['contractorUser']);
        $secondHistory = $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/contractor-history')->assertOk()->json('data.items');
        $firstReturned = collect($secondHistory)->firstWhere('claimRef.recordId', $context['claimId']);
        $secondReturned = collect($secondHistory)->firstWhere('claimRef.recordId', $revisedClaimId);
        $latestRevision = collect($secondHistory)->firstWhere('claimRef.recordId', $secondRevisedClaimId);
        self::assertSame($revisedClaimId, $firstReturned['supersededBy']['recordId']);
        self::assertSame('returned-to-qs', $secondReturned['stage']);
        self::assertSame($secondReturnBody['comments'], $secondReturned['reReturn']['comments']);
        self::assertSame($secondRevisedClaimId, $secondReturned['supersededBy']['recordId']);
        self::assertSame($revisedClaimId, $latestRevision['revisionOf']['recordId']);
        self::assertSame(2, $latestRevision['revisionOf']['businessVersion']);

        self::assertSame(3, DB::table('payment_ipc_claim_qs_decisions')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_re_certifications')->count());
        self::assertSame(2, DB::table('payment_ipc_claim_re_returns')->count());
        self::assertSame($returnBody['comments'], DB::table('payment_ipc_claim_re_returns')->where('claim_id', $context['claimId'])->value('comments'));
    }

    public function test_appointed_contract_scoped_qs_reduces_a_submitted_ipc_and_an_identical_retry_replays_it(): void
    {
        $context = $this->seedSubmittedClaim();
        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000007',
            'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'],
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000003',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($context['qsUser']);

        $body = [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Site measurement supports eight units.',
            'lineDecisions' => [[
                'claimLineId' => 'aa000000-0000-0000-0000-000000000001',
                'certifiedQuantity' => '8.000000000',
                'measuredQuantity' => '8.500000000',
                'reductionReason' => 'Site measurement supports eight units.',
            ]],
        ];

        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:qs-certify', $body, ['Idempotency-Key' => 'qs-certify-reduced-001'])
            ->assertCreated()
            ->assertJsonPath('data.state', 'qs-certified')
            ->assertJsonPath('data.certifiedQuantity', '8.000000000')
            ->assertJsonPath('data.reductionReason', 'Site measurement supports eight units.')
            ->assertJsonPath('data.lines.0.claimedQuantity', '10.000000000')
            ->assertJsonPath('data.lines.0.certifiedQuantity', '8.000000000')
            ->assertJsonPath('data.lines.0.measuredQuantity', '8.500000000')
            ->assertJsonPath('data.lines.0.reductionReason', 'Site measurement supports eight units.')
            ->assertJsonMissingPath('data.amount')
            ->assertJsonMissingPath('data.paymentStatus');

        self::assertSame('8.000000000', DB::table('payment_ipc_claim_qs_decisions')->value('certified_quantity'));
        self::assertSame('Site measurement supports eight units.', DB::table('payment_ipc_claim_qs_decisions')->value('reduction_reason'));
        self::assertSame('8.000000000', DB::table('payment_ipc_claim_qs_line_decisions')->value('certified_quantity'));
        self::assertSame('8.500000000', DB::table('payment_ipc_claim_qs_line_decisions')->value('measured_quantity'));
        self::assertSame('Site measurement supports eight units.', DB::table('payment_ipc_claim_qs_line_decisions')->value('reduction_reason'));
        self::assertSame(1, DB::table('payment_ipc_claim_qs_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-certify')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-qs-decision')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-qs-decision')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        $notice = DB::table('project_notifications')->where('source_type', 'payments.ipc.qs-decision')->first();
        self::assertNotNull($notice);
        self::assertSame($context['projectId'], $notice->project_id);
        self::assertSame($context['contractorAccountId'], $notice->recipient_customer_account_id);
        self::assertSame($context['claimId'], $notice->source_record_id === null ? null : DB::table('payment_ipc_claim_qs_decisions')->where('id', $notice->source_record_id)->value('claim_id'));
        self::assertSame(1, DB::table('project_notifications')->where('source_event_id', $event['eventId'])->count());
        Passport::actingAs($context['contractorUser']);
        $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.code', 'payment-ipc-quantity-reviewed')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.$context['projectId'].'/contracts/'.$context['contractId'].'/payments#ipc-claim-'.$context['claimId'])
            ->assertJsonMissingPath('data.items.0.amount')
            ->assertJsonMissingPath('data.items.0.certifiedQuantity');
        Passport::actingAs($context['qsUser']);
        self::assertSame([], $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')->assertOk()->json('data.items'));
        self::assertSame('workflow.transition.committed', $event['eventType']);
        self::assertSame(2, $event['schemaVersion']);
        self::assertEquals(['name' => 'payments-closeout', 'version' => '1.0.0'], $event['producer']);
        self::assertEquals(['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => 1], $event['source']);
        self::assertEquals(['kind' => 'workflow-transition', 'transition' => 'ipc.qs-certify', 'result' => $event['source'], 'evidenceRefs' => []], $event['payload']);
        self::assertEquals(['projectId' => 'a2000000-0000-0000-0000-000000000001', 'companyId' => 'a1000000-0000-0000-0000-000000000003', 'contractId' => $context['contractId']], $event['scope']);
        self::assertSame($event['scope']['companyId'], $event['attribution']['organisationId']);
        $decisionId = (string) DB::table('payment_ipc_claim_qs_decisions')->value('id');

        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:qs-certify', $body, ['Idempotency-Key' => 'qs-certify-reduced-001'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.reference.recordId', $decisionId)
            ->assertJsonPath('data.certifiedQuantity', '8.000000000');

        $changedMeasurement = $body;
        $changedMeasurement['lineDecisions'][0]['measuredQuantity'] = '8.250000000';
        $this->postJson($this->commandPath($context), $changedMeasurement, ['Idempotency-Key' => 'qs-certify-reduced-001'])
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        self::assertSame(1, DB::table('payment_ipc_claim_qs_decisions')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_qs_line_decisions')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_qs_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-certify')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-qs-decision')->count());
        self::assertSame(1, DB::table('project_notifications')->where('source_event_id', $event['eventId'])->count());
        DB::table('scoped_access_grants')->where('customer_account_id', $context['contractorAccountId'])->update(['status' => 'revoked', 'revoked_at' => now(), 'record_version' => 2]);
        Passport::actingAs($context['contractorUser']);
        self::assertSame([], $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')->assertOk()->json('data.items'));
    }

    public function test_multi_line_reduction_requires_exact_line_positions_and_persists_each_reason(): void
    {
        $context = $this->seedSubmittedClaim();
        DB::table('payment_ipc_claim_lines')->insert([
            'id' => 'aa000000-0000-0000-0000-000000000002',
            'claim_id' => $context['claimId'],
            'site_accepted_quantity_id' => 'ab000000-0000-0000-0000-000000000002',
            'site_quantity_business_version' => 1,
            'site_grade_decision_id' => 'ac000000-0000-0000-0000-000000000002',
            'site_grade' => 'A',
            'site_inspection_request_id' => 'ad000000-0000-0000-0000-000000000002',
            'contract_work_item_id' => 'ae000000-0000-0000-0000-000000000001',
            'contract_business_version' => 1,
            'accepted_quantity' => '9.000000000',
            'claimed_quantity' => '9.000000000',
            'unit' => 'm3',
            'condition_snapshot' => null,
            'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Passport::actingAs($context['qsUser']);

        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '17.000000000',
            'reductionReason' => 'Aggregate reason is insufficient for line allocation.',
        ], ['Idempotency-Key' => 'qs-multiline-ambiguous-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'QS_LINE_ALLOCATION_REQUIRED');
        self::assertSame(0, DB::table('payment_ipc_claim_qs_decisions')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-certify')->count());

        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '17.000000000',
            'lineDecisions' => [
                ['claimLineId' => 'aa000000-0000-0000-0000-000000000001', 'certifiedQuantity' => '9.000000000'],
                ['claimLineId' => 'aa000000-0000-0000-0000-000000000002', 'certifiedQuantity' => '8.000000000', 'measuredQuantity' => '8.5', 'reductionReason' => 'Measured line quantity is eight.'],
            ],
        ], ['Idempotency-Key' => 'qs-measured-invalid-format-001'])->assertBadRequest();
        self::assertSame(0, DB::table('payment_ipc_claim_qs_decisions')->count());

        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '17.000000000',
            'lineDecisions' => [
                ['claimLineId' => 'aa000000-0000-0000-0000-000000000001', 'certifiedQuantity' => '9.000000000'],
                ['claimLineId' => 'aa000000-0000-0000-0000-000000000002', 'certifiedQuantity' => '8.000000000', 'reductionReason' => 'Measured line quantity is eight.'],
            ],
        ], ['Idempotency-Key' => 'qs-multiline-explicit-001'])
            ->assertCreated()
            ->assertJsonPath('data.certifiedQuantity', '17.000000000')
            ->assertJsonPath('data.lines.1.claimLineId', 'aa000000-0000-0000-0000-000000000002')
            ->assertJsonPath('data.lines.1.reductionReason', 'Measured line quantity is eight.');

        self::assertSame(2, DB::table('payment_ipc_claim_qs_line_decisions')->count());
        self::assertSame('8.000000000', DB::table('payment_ipc_claim_qs_line_decisions')->where('claim_line_id', 'aa000000-0000-0000-0000-000000000002')->value('certified_quantity'));
    }

    public function test_quantity_dispute_submission_fails_closed_when_contract_action_capability_is_unset(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '8.000000000', 'reductionReason' => 'Measured reduction.'], ['Idempotency-Key' => 'qs-dispute-gate-001'])->assertCreated();
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000009', 'customer_account_id' => 'a5000000-0000-0000-0000-000000000001',
            'company_id' => 'a1000000-0000-0000-0000-000000000001', 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['payments.ipc.quantity-dispute.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => 'a2000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'], 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000003',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($context['contractorUser']);
        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes', [
            'claimId' => $context['claimId'], 'claimLineId' => 'aa000000-0000-0000-0000-000000000001',
            'expectedBusinessVersion' => 1, 'evidenceFileVersionIds' => ['af000000-0000-0000-0000-000000000099'],
        ], ['Idempotency-Key' => 'contractor-quantity-dispute-gate-001'])->assertStatus(403)->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(0, DB::table('payment_ipc_quantity_disputes')->count());
        self::assertSame('submitted', DB::table('payment_ipc_claims')->where('id', $context['claimId'])->value('state'));
        self::assertSame(1, DB::table('payment_ipc_claim_qs_line_decisions')->count());
    }

    public function test_contractor_dispute_options_expose_file_version_ids_without_internal_evidence_pins(): void
    {
        $context = $this->seedSubmittedClaim();
        DB::table('contracts')->where('id', $context['contractId'])->update([
            'payment_quantity_dispute_contractor_action' => 'payments.ipc.quantity-dispute.submit',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000010', 'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'], 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['payments.ipc.quantity-dispute.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => 'a2000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'], 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000003',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity is eight.',
        ], ['Idempotency-Key' => 'qs-dispute-option-projection-001'])->assertCreated();

        Passport::actingAs($context['contractorUser']);
        $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/contractor-queue')
            ->assertOk()
            ->assertJsonPath('data.options.0.claimId', $context['claimId'])
            ->assertJsonPath('data.options.0.contractorEvidenceFileVersionIds', [])
            ->assertJsonPath('data.options.0.qsEvidenceFileVersionIds', [])
            ->assertJsonMissingPath('data.options.0.contractorEvidenceRefs')
            ->assertJsonMissingPath('data.options.0.qsEvidenceRefs');
    }

    public function test_quantity_dispute_query_exception_does_not_replay_a_receipt_after_login_identity_is_lost(): void
    {
        $context = $this->seedSubmittedClaim();
        $accountId = (string) CustomerAccountLoginIdentity::query()
            ->where('user_id', $context['contractorUser']->id)
            ->value('customer_account_id');
        $commandId = 'b2000000-0000-0000-0000-000000000001';
        DB::table('payment_ipc_quantity_dispute_commands')->insert([
            'command_id' => $commandId,
            'action' => 'submit',
            'dispute_id' => null,
            'actor_customer_account_id' => $accountId,
            'command_fingerprint' => str_repeat('a', 64),
            'result' => json_encode(['status' => 'submitted', 'data' => ['disputeId' => 'b3000000-0000-0000-0000-000000000001']], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);

        $identityAvailable = true;
        $this->mock(CustomerAccountLoginIdentityRepository::class, function ($mock) use ($accountId, &$identityAvailable): void {
            $mock->shouldReceive('findCustomerAccountIdForUser')->andReturnUsing(function () use (&$identityAvailable, $accountId): ?string {
                return $identityAvailable ? $accountId : null;
            });
        });
        $this->mock(SiteContractSourceReader::class, function ($mock) use (&$identityAvailable): void {
            $mock->shouldReceive('contractForSiteForUpdate')->once()->andReturnUsing(
                static function () use (&$identityAvailable): never {
                    $identityAvailable = false;
                    throw new QueryException('mysql', 'select 1', [], new \PDOException('Synthetic concurrent write.'));
                },
            );
        });
        Passport::actingAs($context['contractorUser']);

        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes', [
            'claimId' => $context['claimId'],
            'claimLineId' => 'aa000000-0000-0000-0000-000000000001',
            'expectedBusinessVersion' => 1,
            'evidenceFileVersionIds' => ['af000000-0000-0000-0000-000000000099'],
        ], ['Idempotency-Key' => $commandId])
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertSame(1, DB::table('payment_ipc_quantity_dispute_commands')->where('command_id', $commandId)->count());
        self::assertSame(0, DB::table('payment_ipc_quantity_disputes')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.quantity-dispute.submit')->count());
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

        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000008',
            'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'],
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000003',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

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
            $certificationId = (string) DB::table('payment_ipc_claim_re_certifications')->value('id');
            $notice = DB::table('project_notifications')->where('source_type', 'payments.ipc.re-certification')->where('source_record_id', $certificationId)->first();
            self::assertNotNull($notice);
            self::assertSame($context['contractorAccountId'], $notice->recipient_customer_account_id);
            self::assertSame($response->json('data.eventId'), $notice->source_event_id);

            Carbon::setTestNow($clockStartedAt->copy()->addMinutes(20));
            $this->postJson($this->reCommandPath($context), $body, ['Idempotency-Key' => 're-certify-clock-start-001'])
                ->assertOk()
                ->assertJsonPath('data.outcome', 'historical-result')
                ->assertJsonPath('data.reference.recordId', $certificationId)
                ->assertJsonPath('data.clockStartedAt', $clockOrigin);
        } finally {
            Carbon::setTestNow();
        }

        Passport::actingAs($context['contractorUser']);
        $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.code', 'payment-ipc-re-certified')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.$context['projectId'].'/contracts/'.$context['contractId'].'/payments#ipc-claim-'.$context['claimId'])
            ->assertJsonMissingPath('data.items.0.certifiedQuantity');
        self::assertSame(1, DB::table('project_notifications')->where('source_type', 'payments.ipc.re-certification')->count());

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
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000008')->update([
            'status' => 'revoked', 'revoked_at' => now(), 'permission_ids' => json_encode([], JSON_THROW_ON_ERROR), 'record_version' => 2,
        ]);
        self::assertSame([], $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')->assertOk()->json('data.items'));
    }

    public function test_re_certification_rejects_a_qs_decision_for_a_different_concurrency_version(): void
    {
        $context = $this->seedSubmittedClaim();
        DB::table('payment_ipc_claim_qs_decisions')->insert([
            'id' => 'b2000000-0000-0000-0000-000000000001',
            'claim_id' => $context['claimId'],
            'contract_id' => $context['contractId'],
            'target_business_version' => 1,
            'target_concurrency_version' => 2,
            'certified_quantity' => '8.000000000',
            'reduction_reason' => null,
            'qs_customer_account_id' => CustomerAccountLoginIdentity::query()
                ->where('user_id', $context['qsUser']->id)->value('customer_account_id'),
            'business_version' => 1,
            'decided_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Passport::actingAs($context['reUser']);

        $this->postJson($this->reCommandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
        ], ['Idempotency-Key' => 're-certify-stale-qs-concurrency-001'])
            ->assertConflict()->assertJsonPath('error.code', 'QS_DECISION_REQUIRED');

        self::assertSame(0, DB::table('payment_ipc_claim_re_certifications')->count());
        self::assertSame(0, DB::table('payment_ipc_claim_re_commands')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.re-certify')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-re-certification')->count());
    }

    public function test_re_certification_history_requires_current_contract_read_and_keeps_the_recorded_contract_version_without_writes(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        $this->grantContractRead($context, $context['reUser']);

        Passport::actingAs($context['reUser']);
        $this->getJson($this->reHistoryPath($context))
            ->assertOk()
            ->assertJsonPath('data.page', 1)
            ->assertJsonPath('data.pageSize', 100)
            ->assertJsonPath('data.hasNext', false)
            ->assertJsonPath('data.hasPrevious', false)
            ->assertJsonPath('data.items.0.certificationRef.recordType', 'ipc-re-certification')
            ->assertJsonPath('data.items.0.claimRef.recordId', $context['claimId'])
            ->assertJsonPath('data.items.0.contractRef.recordId', $context['contractId'])
            ->assertJsonPath('data.items.0.contractRef.businessVersion', 1)
            ->assertJsonPath('data.items.0.qsDecisionRef.recordType', 'ipc-qs-decision')
            ->assertJsonPath('data.items.0.certifiedQuantity', '9.000000000')
            ->assertJsonPath('data.items.0.paymentAvailability.status', 'Unavailable')
            ->assertJsonMissingPath('data.items.0.amount')
            ->assertJsonMissingPath('data.items.0.dueAt');

        DB::table('contracts')->where('id', $context['contractId'])->update(['business_version' => 2, 'record_version' => 2]);
        $this->getJson($this->reHistoryPath($context))
            ->assertOk()
            ->assertJsonPath('data.items.0.contractRef.businessVersion', 1)
            ->assertJsonPath('data.items.0.claimBusinessVersion', 1);
        $this->getJson($this->reHistoryPath($context).'?page=0')->assertBadRequest()->assertJsonPath('error.code', 'VALIDATION_FAILED');

        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000007')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($this->reHistoryPath($context))->assertNotFound()->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND');
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000007')->update(['status' => 'active', 'revoked_at' => null]);
        DB::table('execution_appointments')->where('contract_id', $context['contractId'])->update(['status' => 'revoked']);
        $this->getJson($this->reHistoryPath($context))->assertNotFound()->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND');

        // The awarded Contractor is a contract party: contract.read is enough, and without it the history is refused.
        Passport::actingAs($context['contractorUser']);
        $this->getJson($this->reHistoryPath($context))->assertOk()->assertJsonPath('data.items.0.claimRef.recordId', $context['claimId']);
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000011')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($this->reHistoryPath($context))->assertNotFound()->assertJsonPath('error.code', 'CONTRACT_NOT_FOUND');

        self::assertSame(1, DB::table('payment_ipc_claim_re_certifications')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.re-certify')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-re-certification')->count());
    }

    public function test_owner_ceo_locks_the_exact_qs_and_re_certified_claim_as_an_unpaid_instruction_and_replays_it(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000008',
            'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'],
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000003',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        Passport::actingAs($context['ownerUser']);
        $body = $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000001', 'owner.instruction.001');
        $this->postJson($this->ownerCommandPath($context), $body)
            ->assertStatus(202)
            ->assertJsonPath('data.status', 'OwnerApproved')
            ->assertJsonPath('data.paymentStatus', 'Unpaid')
            ->assertJsonPath('data.paymentAvailability.status', 'Unavailable')
            ->assertJsonPath('data.paymentAvailability.missingSource', 'Current contract payment terms, rate, deduction, due-date, bank-evidence, and transfer sources are required before payment can be available.')
            ->assertJsonMissingPath('data.amount')
            ->assertJsonMissingPath('data.dueAt')
            ->assertJsonMissingPath('data.transferId')
            ->assertJsonMissingPath('data.penalty');

        self::assertSame(1, DB::table('payment_ipc_claim_owner_instructions')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_owner_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.owner-approve')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-owner-instruction')->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-owner-instruction')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        $eventId = (string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-owner-instruction')->value('event_id');
        self::assertSame('workflow.transition.committed', $event['eventType']);
        self::assertSame(2, $event['schemaVersion']);
        self::assertEquals(['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => 1], $event['source']);
        self::assertEquals(['kind' => 'workflow-transition', 'transition' => 'ipc.owner-approve', 'result' => $event['source'], 'evidenceRefs' => []], $event['payload']);
        self::assertSame('owner-ceo', $event['attribution']['roleReference']);
        $instructionId = (string) DB::table('payment_ipc_claim_owner_instructions')->value('id');
        $notice = DB::table('project_notifications')->where('source_type', 'payments.ipc.owner-instruction')->where('source_record_id', $instructionId)->first();
        self::assertNotNull($notice);
        self::assertSame($context['contractorAccountId'], $notice->recipient_customer_account_id);
        self::assertSame($eventId, $notice->source_event_id);
        Passport::actingAs($context['contractorUser']);
        $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.code', 'payment-ipc-owner-instruction-recorded')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.$context['projectId'].'/contracts/'.$context['contractId'].'/payments#ipc-claim-'.$context['claimId'])
            ->assertJsonMissingPath('data.items.0.approvedPayableMinor');
        Passport::actingAs($context['ownerUser']);

        $this->postJson($this->ownerCommandPath($context), $body)
            ->assertStatus(202)
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.reference.resultId', $instructionId)
            ->assertJsonPath('data.reference.eventId', $eventId)
            ->assertJsonPath('data.paymentStatus', 'Unpaid');
        self::assertSame(1, DB::table('payment_ipc_claim_owner_instructions')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_owner_commands')->count());
    }

    public function test_owner_payment_status_history_projects_only_the_exact_payable_and_verified_installment_totals_as_statuses(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        Passport::actingAs($context['ownerUser']);
        $this->postJson(
            $this->ownerCommandPath($context),
            $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000201', 'owner.history.instruction'),
        )->assertAccepted();
        $instructionId = (string) DB::table('payment_ipc_claim_owner_instructions')->where('claim_id', $context['claimId'])->value('id');
        $this->grantContractRead($context, $context['ownerUser']);
        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-status-history';
        $this->getJson($path)
            ->assertOk()
            ->assertJsonPath('data.items.0.paymentStatus', 'Unpaid')
            ->assertJsonPath('data.items.0.paymentAvailability.status', 'Unavailable');

        DB::table('payment_ipc_claim_approved_payables')->insert([
            'id' => 'c4000000-0000-0000-0000-000000000201',
            'instruction_id' => $instructionId,
            'claim_id' => $context['claimId'],
            'claim_business_version' => 1,
            'amount_minor' => 10000,
            'currency' => 'USD',
            'evidence_file_version_id' => 'c4000000-0000-0000-0000-000000000202',
            'owner_customer_account_id' => $context['ownerAccountId'],
            'approved_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->getJson($path)
            ->assertOk()
            ->assertJsonPath('data.items.0.paymentStatus', 'Unpaid')
            ->assertJsonPath('data.items.0.paymentAvailability.status', 'Available')
            ->assertJsonMissingPath('data.items.0.approvedPayableMinor');

        DB::table('payment_ipc_claim_installments')->insert([
            'id' => 'c5000000-0000-0000-0000-000000000201',
            'claim_id' => $context['claimId'],
            'instruction_id' => $instructionId,
            'claim_business_version' => 1,
            'verified_transfer_id' => 'c6000000-0000-0000-0000-000000000201',
            'transfer_reference' => 'SYNTHETIC-TRANSFER-1',
            'amount_minor' => 4000,
            'currency' => 'USD',
            'transferred_at' => now(),
            'evidence_file_version_ids' => json_encode(['c4000000-0000-0000-0000-000000000203'], JSON_THROW_ON_ERROR),
            'verifying_customer_account_id' => $context['financeAccountId'],
            'verifying_role_id' => 'owner-finance',
            'event_id' => 'c7000000-0000-0000-0000-000000000201',
            'verified_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $partialResponse = $this->getJson($path)
            ->assertOk()
            ->assertJsonPath('data.items.0.paymentStatus', 'PartiallyPaid')
            ->assertJsonPath('data.items.0.paymentAvailability.status', 'Available');
        self::assertStringNotContainsString('4000', $partialResponse->getContent());
        self::assertStringNotContainsString('10000', $partialResponse->getContent());

        DB::table('payment_ipc_claim_installments')->insert([
            'id' => 'c5000000-0000-0000-0000-000000000202',
            'claim_id' => $context['claimId'],
            'instruction_id' => $instructionId,
            'claim_business_version' => 1,
            'verified_transfer_id' => 'c6000000-0000-0000-0000-000000000202',
            'transfer_reference' => 'SYNTHETIC-TRANSFER-2',
            'amount_minor' => 6000,
            'currency' => 'USD',
            'transferred_at' => now(),
            'evidence_file_version_ids' => json_encode(['c4000000-0000-0000-0000-000000000204'], JSON_THROW_ON_ERROR),
            'verifying_customer_account_id' => $context['financeAccountId'],
            'verifying_role_id' => 'owner-finance',
            'event_id' => 'c7000000-0000-0000-0000-000000000202',
            'verified_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $auditCount = DB::table('payment_ipc_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $paidResponse = $this->getJson($path)
            ->assertOk()
            ->assertJsonPath('data.items.0.paymentStatus', 'Paid')
            ->assertJsonPath('data.items.0.paymentAvailability.status', 'Available');
        self::assertStringNotContainsString('10000', $paidResponse->getContent());
        self::assertStringNotContainsString('SYNTHETIC-TRANSFER', $paidResponse->getContent());
        self::assertSame($auditCount, DB::table('payment_ipc_audits')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    #[DataProvider('invalidPaymentHistoryInstallmentBindings')]
    public function test_owner_payment_status_history_fails_closed_for_wrong_currency_or_ipc_version(string $field, int|string $value): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        Passport::actingAs($context['ownerUser']);
        $this->postJson(
            $this->ownerCommandPath($context),
            $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000202', 'owner.history.invalid-source'),
        )->assertAccepted();
        $instructionId = (string) DB::table('payment_ipc_claim_owner_instructions')->where('claim_id', $context['claimId'])->value('id');
        DB::table('payment_ipc_claim_approved_payables')->insert([
            'id' => 'c4000000-0000-0000-0000-000000000301',
            'instruction_id' => $instructionId,
            'claim_id' => $context['claimId'],
            'claim_business_version' => 1,
            'amount_minor' => 10000,
            'currency' => 'USD',
            'evidence_file_version_id' => 'c4000000-0000-0000-0000-000000000302',
            'owner_customer_account_id' => $context['ownerAccountId'],
            'approved_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('payment_ipc_claim_installments')->insert([
            'id' => 'c5000000-0000-0000-0000-000000000301',
            'claim_id' => $context['claimId'],
            'instruction_id' => $instructionId,
            'claim_business_version' => $field === 'claim_business_version' ? $value : 1,
            'verified_transfer_id' => 'c6000000-0000-0000-0000-000000000301',
            'transfer_reference' => 'SYNTHETIC-TRANSFER-INVALID',
            'amount_minor' => 4000,
            'currency' => $field === 'currency' ? $value : 'USD',
            'transferred_at' => now(),
            'evidence_file_version_ids' => json_encode(['c4000000-0000-0000-0000-000000000303'], JSON_THROW_ON_ERROR),
            'verifying_customer_account_id' => $context['financeAccountId'],
            'verifying_role_id' => 'owner-finance',
            'event_id' => 'c7000000-0000-0000-0000-000000000301',
            'verified_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->grantContractRead($context, $context['ownerUser']);

        $response = $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-status-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.paymentStatus', 'Unavailable')
            ->assertJsonPath('data.items.0.paymentAvailability.status', 'Unavailable');
        foreach (['approvedPayableMinor', 'verifiedPaidMinor', 'balanceDueMinor', 'currency', 'transferReference', 'evidenceFileVersionIds'] as $fieldName) {
            $response->assertJsonMissingPath('data.items.0.'.$fieldName);
        }
    }

    /** @return array<string,array{string,int|string}> */
    public static function invalidPaymentHistoryInstallmentBindings(): array
    {
        return [
            'currency comparison is exact' => ['currency', 'usd'],
            'IPC business version is exact' => ['claim_business_version', 2],
        ];
    }

    public function test_owner_dispute_records_reason_routes_to_re_and_blocks_instruction_until_immutable_response(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        $ownerDisputePath = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/owner-dispute';
        $body = ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'reason' => 'Please review the certified quantity against the submitted records.'];

        Passport::actingAs($context['ownerUser']);
        $wrongContractPath = '/api/v1/contracts/f9000000-0000-0000-0000-000000000001/payment-ipc-claims/'.$context['claimId'].'/owner-dispute';
        $this->postJson($wrongContractPath, $body, ['Idempotency-Key' => 'owner.dispute.wrong-contract'])->assertNotFound();
        $this->postJson($ownerDisputePath, ['expectedBusinessVersion' => 2, 'expectedConcurrencyVersion' => 1, 'reason' => $body['reason']], ['Idempotency-Key' => 'owner.dispute.stale'])
            ->assertConflict();
        $this->postJson($ownerDisputePath, ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'reason' => '     '], ['Idempotency-Key' => 'owner.dispute.empty'])
            ->assertBadRequest();
        self::assertSame(0, DB::table('payment_ipc_owner_disputes')->count());
        $disputeReceipt = $this->postJson($ownerDisputePath, $body, ['Idempotency-Key' => 'owner.dispute.001'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'awaiting-re-review')
            ->assertJsonPath('data.target.recordId', $context['claimId'])
            ->assertJsonMissingPath('data.amount');
        $disputeId = $disputeReceipt->json('data.disputeId');
        $disputeEventId = $disputeReceipt->json('data.eventId');
        $this->postJson($ownerDisputePath, $body, ['Idempotency-Key' => 'owner.dispute.001'])
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.disputeId', $disputeId)->assertJsonPath('data.eventId', $disputeEventId);
        $this->postJson($ownerDisputePath, [...$body, 'reason' => 'Changed reason under the same command key.'], ['Idempotency-Key' => 'owner.dispute.001'])
            ->assertConflict();
        self::assertSame(1, DB::table('payment_ipc_owner_disputes')->count());
        self::assertSame(1, DB::table('payment_ipc_owner_dispute_commands')->where('action', 'owner-dispute')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.owner-dispute')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-owner-dispute')->count());

        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000070', 'owner.blocked.by.dispute'))
            ->assertConflict()->assertJsonPath('error.code', 'OWNER_DISPUTE_OPEN');
        self::assertSame(0, DB::table('payment_ipc_claim_owner_instructions')->count());

        Passport::actingAs($context['reUser']);
        $queuePath = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-owner-disputes/re-queue';
        $this->getJson($queuePath)->assertOk()
            ->assertJsonPath('data.0.disputeId', DB::table('payment_ipc_owner_disputes')->value('id'))
            ->assertJsonPath('data.0.ownerReason', $body['reason'])
            ->assertJsonPath('nextCursor', null)
            ->assertJsonMissingPath('data.0.amount');
        $this->getJson($queuePath.'?cursor=not-a-valid-cursor')->assertBadRequest();
        DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $context['claimId'])->update(['target_concurrency_version' => 2]);
        $this->getJson($queuePath)->assertOk()->assertJsonCount(0, 'data');
        DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $context['claimId'])->update(['target_concurrency_version' => 1]);
        DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $context['claimId'])->update(['target_business_version' => 2]);
        $this->getJson($queuePath)->assertOk()->assertJsonCount(0, 'data');
        DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $context['claimId'])->update(['target_business_version' => 1]);
        DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $context['claimId'])->update(['target_concurrency_version' => 2]);
        $this->getJson($queuePath)->assertOk()->assertJsonCount(0, 'data');
        DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $context['claimId'])->update(['target_concurrency_version' => 1]);
        DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $context['claimId'])->update(['target_business_version' => 2]);
        $this->getJson($queuePath)->assertOk()->assertJsonCount(0, 'data');
        DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $context['claimId'])->update(['target_business_version' => 1]);
        $responseBody = ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'responseReason' => 'Reviewed the exact source records; certification rationale stands.'];
        $responsePath = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-owner-disputes/'.DB::table('payment_ipc_owner_disputes')->value('id').'/re-review';

        $this->postJson($responsePath, [...$responseBody, 'responseReason' => '     '], ['Idempotency-Key' => 're.dispute.review.empty'])
            ->assertBadRequest();

        $otherReAccountId = 'a5000000-0000-0000-0000-000000000010';
        $otherReUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => $otherReAccountId,
            'company_id' => $context['consultantCompanyId'],
            'label' => 'Other appointed Resident Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $otherReAccountId, 'user_id' => $otherReUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000010',
            'customer_account_id' => $otherReAccountId,
            'company_id' => $context['consultantCompanyId'],
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['payments.ipc.re-certify'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['qs-certified']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => 'a2000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000003',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        Passport::actingAs($otherReUser);
        $this->postJson($responsePath, $responseBody, ['Idempotency-Key' => 're.dispute.review.other-re'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
        self::assertSame(0, DB::table('payment_ipc_owner_dispute_responses')->count());
        self::assertSame(0, DB::table('payment_ipc_owner_dispute_commands')->where('action', 're-review')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.owner-dispute.re-review')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-owner-dispute-response')->count());

        Passport::actingAs($context['reUser']);
        $responseReceipt = $this->postJson($responsePath, $responseBody, ['Idempotency-Key' => 're.dispute.review.001'])
            ->assertCreated()->assertJsonPath('data.status', 're-reviewed')->assertJsonMissingPath('data.amount');
        $responseId = (string) $responseReceipt->json('data.responseId');
        $notice = DB::table('project_notifications')->where('source_type', 'payments.ipc.owner-dispute-response')->where('source_record_id', $responseId)->first();
        self::assertNotNull($notice);
        self::assertSame($context['ownerAccountId'], $notice->recipient_customer_account_id);
        self::assertSame($responseReceipt->json('data.eventId'), $notice->source_event_id);
        self::assertSame(1, DB::table('project_notifications')->where('source_event_id', $responseReceipt->json('data.eventId'))->count());
        $this->postJson($responsePath, $responseBody, ['Idempotency-Key' => 're.dispute.review.001'])
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.responseId', $responseReceipt->json('data.responseId'))
            ->assertJsonPath('data.eventId', $responseReceipt->json('data.eventId'));
        $this->postJson($responsePath, [...$responseBody, 'responseReason' => 'Changed response under the same command key.'], ['Idempotency-Key' => 're.dispute.review.001'])
            ->assertConflict();

        Passport::actingAs($context['ownerUser']);
        $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-owner-disputes')
            ->assertOk()->assertJsonPath('data.0.ownerReason', $body['reason'])
            ->assertJsonPath('data.0.reResponse.reason', $responseBody['responseReason']);
        $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.code', 'payment-ipc-owner-dispute-reviewed')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/projects/'.$context['projectId'].'/contracts/'.$context['contractId'].'/payments#ipc-owner-dispute-'.$disputeId)
            ->assertJsonMissingPath('data.items.0.responseReason');
        Passport::actingAs($context['financeUser']);
        self::assertSame([], $this->getJson('/api/v1/projects/'.$context['projectId'].'/notifications')->assertOk()->json('data.items'));
        Passport::actingAs($context['contractorUser']);
        $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-owner-disputes')->assertForbidden();
        Passport::actingAs($context['ownerUser']);
        $this->getJson($this->ownerQueuePath($context))->assertOk()->assertJsonPath('data.0.claimId', $context['claimId']);
        self::assertSame(0, DB::table('payment_ipc_claim_owner_instructions')->count());
        self::assertSame(2, DB::table('outbox_messages')->whereIn('aggregate_type', ['payments.ipc-owner-dispute', 'payments.ipc-owner-dispute-response'])->count());
        $event = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-owner-dispute')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('ipc.owner-dispute', $event['payload']['transition']);
        self::assertSame('OwnerCeo', $event['attribution']['roleReference']);
        self::assertSame($context['ownerCompanyId'], $event['scope']['companyId']);
        $responseEvent = json_decode((string) DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-owner-dispute-response')->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('ipc.owner-dispute.re-review', $responseEvent['payload']['transition']);
        self::assertSame('ResidentEngineer', $responseEvent['attribution']['roleReference']);
        self::assertSame($context['ownerCompanyId'], $responseEvent['scope']['companyId']);
        self::assertSame($context['consultantCompanyId'], $responseEvent['attribution']['organisationId']);
    }

    public function test_owner_finance_requires_its_explicit_capability_and_the_owner_stage_denies_missing_or_stale_consultant_sources_without_writes(): void
    {
        $context = $this->seedSubmittedClaim();
        $body = $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000002', 'owner.no.re.001');

        Passport::actingAs($context['ownerUser']);
        $this->postJson($this->ownerCommandPath($context), $body)
            ->assertConflict()
            ->assertJsonPath('error.code', 'RE_CERTIFICATION_REQUIRED');
        $this->assertNoOwnerWrites();

        $this->certifyThroughResidentEngineer($context);
        Passport::actingAs($context['qsUser']);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000003', 'owner.same.qs.001'))->assertForbidden();
        $this->assertNoOwnerWrites();

        Passport::actingAs($context['reUser']);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000004', 'owner.same.re.001'))->assertForbidden();
        $this->assertNoOwnerWrites();

        Passport::actingAs($context['ownerUser']);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000005', 'owner.stale.001', 1, 2))
            ->assertConflict()
            ->assertJsonPath('error.code', 'RE_CERTIFICATION_REQUIRED');
        $this->assertNoOwnerWrites();

        DB::table('scoped_access_grants')->where('id', $context['ownerGrantId'])->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000006', 'owner.revoked.001'))->assertForbidden();
        $this->assertNoOwnerWrites();

    }

    public function test_separately_authorised_owner_finance_locks_an_unpaid_instruction(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);

        Passport::actingAs($context['financeUser']);
        DB::table('scoped_access_grants')->where('id', $context['financeGrantId'])->update(['permission_ids' => json_encode([], JSON_THROW_ON_ERROR)]);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000007', 'owner.finance.denied.001'))
            ->assertForbidden();
        $this->assertNoOwnerWrites();

        DB::table('scoped_access_grants')->where('id', $context['financeGrantId'])->update(['permission_ids' => json_encode(['ipc.owner-approve'], JSON_THROW_ON_ERROR)]);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000008', 'owner.finance.001'))
            ->assertStatus(202)
            ->assertJsonPath('data.paymentStatus', 'Unpaid')
            ->assertJsonPath('data.paymentAvailability.status', 'Unavailable');
    }

    public function test_owner_adds_the_missing_payable_once_to_an_instruction_approved_without_one(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);
        $path = '/api/v1/contracts/'.$context['contractId'].'/ipc-versions/'.$context['claimId'].'/commands/set-approved-payable';
        $target = ['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => 1];
        $command = fn (string $commandId, string $retryKey, string $evidenceId): array => ['command' => [
            'commandId' => $commandId, 'commandType' => 'ipc.approved-payable-set', 'target' => $target, 'businessVersion' => $target,
            'expectedConcurrencyVersion' => 1, 'retryKey' => $retryKey, 'approvedPayableMinor' => 9500,
            'approvedPayableCurrency' => 'EGP', 'approvedPayableEvidenceFileVersionId' => $evidenceId,
        ]];
        // The stored phase vocabulary is "Payments" while Payment services ask for "Payment", so a Payment-only
        // restriction never matches; use the all-phase restriction live grants carry.
        DB::table('scoped_access_grants')->whereIn('id', [$context['financeGrantId'], 'a9000000-0000-0000-0000-000000000005'])->update([
            'permission_ids' => json_encode(['ipc.owner-approve'], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['re-certified']], JSON_THROW_ON_ERROR),
        ]);

        Passport::actingAs($context['financeUser']);
        $this->postJson($path, $command('c3000000-0000-4000-8000-000000000001', 'set.payable.early', 'c3000000-0000-4000-8000-0000000000ff'))
            ->assertStatus(409)->assertJsonPath('error.code', 'OWNER_APPROVAL_REQUIRED');

        Passport::actingAs($context['ownerUser']);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'c3000000-0000-4000-8000-000000000002', 'owner.no.payable.001'))
            ->assertAccepted()->assertJsonPath('data.paymentAvailability.status', 'Unavailable');

        Passport::actingAs($context['financeUser']);
        $evidenceId = (string) $this->post(
            '/api/v1/contracts/'.$context['contractId'].'/ipc-versions/'.$context['claimId'].'/evidence/approved-payable',
            ['businessVersion' => 1, 'expectedConcurrencyVersion' => 1,
                'file' => UploadedFile::fake()->createWithContent('synthetic-late-payable.pdf', '%PDF-1.7 synthetic payable added after approval.')],
            ['Idempotency-Key' => 'c3000000-0000-4000-8000-000000000003'],
        )->assertCreated()->json('data.fileVersionId');

        $this->postJson($path, $command('c3000000-0000-4000-8000-000000000004', 'set.payable.001', $evidenceId))
            ->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.approvedPayableMinor', 9500)
            ->assertJsonPath('data.paymentAvailability.status', 'Available');
        $this->postJson($path, $command('c3000000-0000-4000-8000-000000000004', 'set.payable.001', $evidenceId))
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        $this->postJson($path, $command('c3000000-0000-4000-8000-000000000005', 'set.payable.002', $evidenceId))
            ->assertStatus(409)->assertJsonPath('error.code', 'PAYABLE_ALREADY_SET');

        $payable = DB::table('payment_ipc_claim_approved_payables')->where('claim_id', $context['claimId'])->first();
        self::assertNotNull($payable);
        self::assertSame(9500, (int) $payable->amount_minor);
        self::assertSame($evidenceId, $payable->evidence_file_version_id);
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.approved-payable-set')->count());

        // Owner report 11 Dec 2026: the status history follows the payable added later, as the payment position does.
        $this->grantContractRead($context, $context['ownerUser']);
        Passport::actingAs($context['ownerUser']);
        $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-status-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.paymentStatus', 'Unpaid')
            ->assertJsonPath('data.items.0.paymentAvailability.status', 'Available');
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
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.500000000',
            'lineDecisions' => [[
                'claimLineId' => 'aa000000-0000-0000-0000-000000000001',
                'certifiedQuantity' => '8.500000000',
                'measuredQuantity' => '8.750000000',
                'reductionReason' => 'Measurement supports a lower certified quantity.',
            ]],
        ], ['Idempotency-Key' => 're-queue-qs-first-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $this->getJson($this->reQueuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.claimId', $context['claimId'])
            ->assertJsonPath('data.0.certifiedQuantity', '8.500000000')
            ->assertJsonPath('data.0.lines.0.acceptedQuantityRef', [
                'recordType' => 'accepted-quantity',
                'recordId' => 'ab000000-0000-0000-0000-000000000001',
                'businessVersion' => 1,
            ])
            ->assertJsonPath('data.0.lines.0.acceptedQuantity', '9.000000000')
            ->assertJsonPath('data.0.lines.0.claimLineId', 'aa000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.0.lines.0.qsEvidenceFileVersionIds', [])
            ->assertJsonPath('data.0.lines.0.qsLineDecision', [
                'certifiedQuantity' => '8.500000000',
                'measuredQuantity' => '8.750000000',
                'reductionReason' => 'Measurement supports a lower certified quantity.',
            ])
            ->assertJsonMissingPath('data.0.submittedByCustomerAccountId')
            ->assertJsonMissingPath('data.0.qsCustomerAccountId')
            ->assertJsonMissingPath('data.0.storageLocator');

        $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/aa000000-0000-0000-0000-000000000001/evidence/af000000-0000-0000-0000-000000000099')
            ->assertNotFound();

        $this->postJson($this->reCommandPath($context), ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1], ['Idempotency-Key' => 're-queue-commit-001'])->assertCreated();
        $this->getJson($this->reQueuePath($context))->assertOk()->assertExactJson(['data' => []]);
        $this->getJson('/api/v1/contracts/a3000000-0000-0000-0000-000000000099/payment-ipc-claims/re-queue')->assertNotFound();
    }

    public function test_re_can_preview_only_the_exact_qs_evidence_pinned_to_the_pending_line(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $this->seedCompanyOperationalSubscription($context['consultantCompanyId'], 'a5000000-0000-0000-0000-000000000002');
        $lineId = 'aa000000-0000-0000-0000-000000000001';

        Passport::actingAs($context['qsUser']);
        $upload = $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('qs-measurement.pdf', 'Synthetic QS evidence bytes.'),
        ], ['Idempotency-Key' => 'fe000000-0000-4000-8000-000000000001'])->assertCreated();
        $fileVersionId = $upload->json('data.fileVersionId');
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
            'lineDecisions' => [[
                'claimLineId' => $lineId,
                'certifiedQuantity' => '9.000000000',
                'evidenceFileVersionIds' => [$fileVersionId],
            ]],
        ], ['Idempotency-Key' => 'qs-preview-decision-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $this->getJson($this->reQueuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.claimLineId', $lineId)
            ->assertJsonPath('data.0.lines.0.qsEvidenceFileVersionIds.0', $fileVersionId);

        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/evidence/'.$fileVersionId;
        $download = $this->get($path)
            ->assertOk()
            ->assertHeader('Content-Length', (string) strlen('Synthetic QS evidence bytes.'))
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertSame('Synthetic QS evidence bytes.', $download->streamedContent());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.started')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.completed')->count());

        $this->get('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/evidence/af000000-0000-0000-0000-000000000099')->assertNotFound();
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.started')->count());

        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000004')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->get($path)->assertNotFound();
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.started')->count());
    }

    public function test_re_qs_evidence_stream_requires_the_current_evidence_company_after_queue_authorization(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $lineId = 'aa000000-0000-0000-0000-000000000001';

        Passport::actingAs($context['qsUser']);
        $fileVersionId = (string) $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('qs-reduction.pdf', 'Synthetic QS queue evidence.'),
        ], ['Idempotency-Key' => 'b3100000-0000-0000-0000-000000000001'])
            ->assertCreated()
            ->json('data.fileVersionId');
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity is eight.',
            'lineDecisions' => [[
                'claimLineId' => $lineId,
                'certifiedQuantity' => '8.000000000',
                'reductionReason' => 'Measured quantity is eight.',
                'evidenceFileVersionIds' => [$fileVersionId],
            ]],
        ], ['Idempotency-Key' => 'b3100000-0000-0000-0000-000000000002'])->assertCreated();

        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/evidence/'.$fileVersionId;
        Passport::actingAs($context['reUser']);
        $allowed = $this->get($path)
            ->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Length', (string) strlen('Synthetic QS queue evidence.'))
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private');
        self::assertSame('Synthetic QS queue evidence.', $allowed->streamedContent());
        self::assertSame(2, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.qs-evidence.download.started',
            'payments.ipc.qs-evidence.download.completed',
        ])->count());

        $rivalCompanyId = 'a1000000-0000-0000-0000-000000000004';
        $rivalAccountId = 'a5000000-0000-0000-0000-000000000007';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic rival consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic rival RE account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        $this->seedCompanyOperationalSubscription($rivalCompanyId, $rivalAccountId);
        DB::table('execution_appointments')->insert([
            'id' => 'a8000000-0000-0000-0000-000000000007',
            'project_id' => $context['projectId'],
            'contract_id' => $context['contractId'],
            'company_id' => $rivalCompanyId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1100000-0000-0000-0000-000000000001',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['payments.ipc.re-certify'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['qs-certified']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        Passport::actingAs($rivalUser);
        $denied = $this->get($path)->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_QS_EVIDENCE_NOT_FOUND');
        self::assertFalse($denied->headers->has('Content-Disposition'));
        self::assertFalse($denied->headers->has('Content-Length'));
        self::assertNotSame('application/octet-stream', $denied->headers->get('Content-Type'));
        self::assertStringNotContainsString('Synthetic QS queue evidence.', $denied->getContent());
        self::assertStringNotContainsString('qs-reduction.pdf', $denied->getContent());
        self::assertStringNotContainsString($fileVersionId, $denied->getContent());
        self::assertStringNotContainsString($context['claimId'], $denied->getContent());
        self::assertSame(2, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.qs-evidence.download.started',
            'payments.ipc.qs-evidence.download.completed',
        ])->count());
    }

    public function test_qs_evidence_upload_rejects_a_customer_account_switch_before_receipt_write(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $alternateAccountId = 'a5000000-0000-0000-0000-000000000007';
        CustomerAccount::query()->create([
            'id' => $alternateAccountId,
            'company_id' => 'a1000000-0000-0000-0000-000000000003',
            'label' => 'Alternate appointed QS account',
            'status' => 'active',
            'record_version' => 1,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000008',
            'customer_account_id' => $alternateAccountId,
            'company_id' => 'a1000000-0000-0000-0000-000000000003',
            'role_id' => 'execution-quantity-surveyor',
            'permission_ids' => ['payments.ipc.qs-certify'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => 'a2000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000002',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        $identitySwitched = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$identitySwitched, $context, $alternateAccountId): void {
            if ($identitySwitched || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')) {
                return;
            }

            $identitySwitched = true;
            DB::table('customer_account_login_identities')
                ->where('user_id', $context['qsUser']->id)
                ->update(['customer_account_id' => $alternateAccountId]);
        });

        Passport::actingAs($context['qsUser']);
        $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/aa000000-0000-0000-0000-000000000001/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('identity-switch.pdf', 'Synthetic identity-switch evidence.'),
        ], ['Idempotency-Key' => 'fe000000-0000-4000-8000-000000000002'])->assertNotFound();

        self::assertTrue($identitySwitched, 'The account mapping must switch during the upload receipt transaction.');
        self::assertSame($alternateAccountId, DB::table('customer_account_login_identities')->where('user_id', $context['qsUser']->id)->value('customer_account_id'));
        self::assertSame(0, DB::table('controlled_file_versions')->count());
        self::assertSame(0, DB::table('controlled_file_upload_receipts')->count());
    }

    public function test_qs_source_evidence_preview_rejects_a_guessed_file_version_not_pinned_to_the_claim_line(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $this->getJson($this->queuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.evidenceFileVersionIds', []);

        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/qs-queue/'.$context['claimId'].'/lines/aa000000-0000-0000-0000-000000000001/source-evidence/af000000-0000-0000-0000-000000000099';
        $this->get($path)->assertNotFound();
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.claim-source-evidence.download.started')->count());
    }

    public function test_qs_source_evidence_preview_does_not_audit_a_private_stream_without_a_determinable_length(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $lineId = 'aa000000-0000-0000-0000-000000000001';

        Passport::actingAs($context['qsUser']);
        $fileVersionId = (string) $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('source-evidence.pdf', 'Synthetic IPC source evidence.'),
        ], ['Idempotency-Key' => 'fe000000-0000-4000-8000-000000000003'])
            ->assertCreated()
            ->json('data.fileVersionId');
        $metadata = app(FileVersionRepository::class)->findOriginalVersionForOwnerScope(
            $fileVersionId, $context['projectId'], $context['contractId'], 'ipc-claim-line', $lineId, 1,
        );
        self::assertNotNull($metadata);
        DB::table('payment_ipc_claim_lines')->where('id', $lineId)->update([
            'evidence_refs' => json_encode([$metadata->evidenceRef], JSON_THROW_ON_ERROR),
        ]);

        if (! in_array('unstatable-payment-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-payment-evidence', UnstatablePaymentEvidenceStream::class);
        }
        UnstatablePaymentEvidenceStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-payment-evidence://source', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });

        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/qs-queue/'.$context['claimId'].'/lines/'.$lineId.'/source-evidence/'.$fileVersionId;
        $this->get($path)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee('Synthetic IPC source evidence.', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length');
        self::assertSame(1, UnstatablePaymentEvidenceStream::$closeCount);
        self::assertSame(0, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.claim-source-evidence.download.started',
            'payments.ipc.claim-source-evidence.download.completed',
        ])->count());
    }

    public function test_re_and_owner_qs_decision_evidence_do_not_audit_an_unstatable_stream(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $lineId = 'aa000000-0000-0000-0000-000000000001';

        Passport::actingAs($context['qsUser']);
        $fileVersionId = (string) $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('decision-evidence.pdf', 'Synthetic IPC decision evidence.'),
        ], ['Idempotency-Key' => 'fe000000-0000-4000-8000-000000000004'])
            ->assertCreated()
            ->json('data.fileVersionId');
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
            'lineDecisions' => [[
                'claimLineId' => $lineId,
                'certifiedQuantity' => '9.000000000',
                'evidenceFileVersionIds' => [$fileVersionId],
            ]],
        ], ['Idempotency-Key' => 'decision-evidence-unstatable-qs-decision-001'])->assertCreated();

        if (! in_array('unstatable-payment-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-payment-evidence', UnstatablePaymentEvidenceStream::class);
        }
        UnstatablePaymentEvidenceStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-payment-evidence://decision', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });

        $rePath = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/evidence/'.$fileVersionId;
        Passport::actingAs($context['reUser']);
        $reUnavailable = $this->get($rePath)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee('Synthetic IPC decision evidence.', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length');
        self::assertNotSame('application/octet-stream', $reUnavailable->headers->get('Content-Type'));
        self::assertSame(1, UnstatablePaymentEvidenceStream::$closeCount);

        $this->postJson($this->reCommandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
        ], ['Idempotency-Key' => 'decision-evidence-unstatable-re-certification-001'])->assertCreated();

        $ownerPath = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/owner-queue/'.$context['claimId'].'/lines/'.$lineId.'/evidence/'.$fileVersionId;
        Passport::actingAs($context['ownerUser']);
        $ownerUnavailable = $this->get($ownerPath)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee('Synthetic IPC decision evidence.', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length');
        self::assertNotSame('application/octet-stream', $ownerUnavailable->headers->get('Content-Type'));
        self::assertSame(2, UnstatablePaymentEvidenceStream::$closeCount);
        self::assertSame(0, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.qs-evidence.download.started',
            'payments.ipc.qs-evidence.download.completed',
        ])->count());
    }

    public function test_owner_can_preview_only_exact_qs_evidence_for_a_pending_claim_and_revocation_hides_it(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $lineId = 'aa000000-0000-0000-0000-000000000001';

        Passport::actingAs($context['qsUser']);
        $upload = $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('owner-review-measurement.pdf', 'Synthetic owner review bytes.'),
        ], ['Idempotency-Key' => 'fe000000-0000-4000-8000-000000000005'])->assertCreated();
        $fileVersionId = $upload->json('data.fileVersionId');
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
            'lineDecisions' => [[
                'claimLineId' => $lineId,
                'certifiedQuantity' => '9.000000000',
                'evidenceFileVersionIds' => [$fileVersionId],
            ]],
        ], ['Idempotency-Key' => 'owner-preview-qs-decision-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $this->postJson($this->reCommandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
        ], ['Idempotency-Key' => 'owner-preview-re-certification-001'])->assertCreated();

        Passport::actingAs($context['ownerUser']);
        $this->getJson($this->ownerQueuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.qsEvidenceFileVersionIds.0', $fileVersionId);

        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/owner-queue/'.$context['claimId'].'/lines/'.$lineId.'/evidence/'.$fileVersionId;
        $download = $this->get($path)
            ->assertOk()
            ->assertHeader('Content-Length', (string) strlen('Synthetic owner review bytes.'))
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        self::assertSame('Synthetic owner review bytes.', $download->streamedContent());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.started')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.completed')->count());

        $this->get('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/owner-queue/'.$context['claimId'].'/lines/'.$lineId.'/evidence/af000000-0000-0000-0000-000000000099')->assertNotFound();
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.started')->count());

        DB::table('scoped_access_grants')->where('id', $context['ownerGrantId'])->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->get($path)->assertNotFound();
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.qs-evidence.download.started')->count());
    }

    public function test_quantity_dispute_evidence_route_hides_guessed_disputes_and_wrong_audience(): void
    {
        $context = $this->seedSubmittedClaim();
        DB::table('scoped_access_grants')->where('id', $context['ownerGrantId'])->update([
            'permission_ids' => json_encode(['ipc.owner-approve', 'contract.read'], JSON_THROW_ON_ERROR),
        ]);
        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/owner/b3000000-0000-0000-0000-000000000099/evidence/qs/af000000-0000-0000-0000-000000000099';

        Passport::actingAs($context['ownerUser']);
        $this->get($path)->assertNotFound();

        Passport::actingAs($context['contractorUser']);
        $this->get(str_replace('/owner/', '/re/', $path))->assertNotFound();

        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.quantity-dispute.evidence.download.started')->count());
    }

    public function test_rival_with_exact_contract_read_cannot_fetch_pinned_quantity_dispute_evidence(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $lineId = 'aa000000-0000-0000-0000-000000000001';
        $disputeId = 'b3000000-0000-0000-0000-000000000010';

        Passport::actingAs($context['qsUser']);
        $fileVersionId = (string) $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('qs-reduction.pdf', 'Synthetic QS dispute evidence.'),
        ], ['Idempotency-Key' => 'b3000000-0000-0000-0000-000000000011'])
            ->assertCreated()
            ->json('data.fileVersionId');
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity is eight.',
            'lineDecisions' => [[
                'claimLineId' => $lineId,
                'certifiedQuantity' => '8.000000000',
                'reductionReason' => 'Measured quantity is eight.',
                'evidenceFileVersionIds' => [$fileVersionId],
            ]],
        ], ['Idempotency-Key' => 'b3000000-0000-0000-0000-000000000012'])->assertCreated();

        DB::table('contracts')->where('id', $context['contractId'])->update([
            'payment_quantity_review_window_seconds' => 300,
            'payment_quantity_dispute_re_review_action' => 'payments.ipc.quantity-dispute.re-review',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000011',
            'customer_account_id' => 'a5000000-0000-0000-0000-000000000004',
            'company_id' => $context['consultantCompanyId'],
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['payments.ipc.quantity-dispute.re-review'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['disputed']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        DB::table('payment_ipc_quantity_disputes')->insert([
            'id' => $disputeId,
            'claim_id' => $context['claimId'],
            'claim_line_id' => $lineId,
            'project_id' => $context['projectId'],
            'contract_id' => $context['contractId'],
            'ipc_business_version' => 1,
            'original_claimed_quantity' => '9.000000000',
            'qs_quantity' => '8.000000000',
            'qs_reduction_reason' => 'Measured quantity is eight.',
            'contractor_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'contractor_customer_account_id' => $context['contractorAccountId'],
            'contractor_company_id' => $context['contractorCompanyId'],
            'submitted_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/re/'.$disputeId.'/evidence/qs/'.$fileVersionId;
        Passport::actingAs($context['reUser']);
        $allowed = $this->get($path)
            ->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Length', (string) strlen('Synthetic QS dispute evidence.'))
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private');
        self::assertSame('Synthetic QS dispute evidence.', $allowed->streamedContent());
        self::assertSame(2, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.quantity-dispute.evidence.download.started',
            'payments.ipc.quantity-dispute.evidence.download.completed',
        ])->count());

        $privateVersion = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($privateVersion);

        $rivalCompanyId = 'a1000000-0000-0000-0000-000000000004';
        $rivalAccountId = 'a5000000-0000-0000-0000-000000000007';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic rival contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic rival account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000012',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $rivalGrant = DB::table('scoped_access_grants')->where('id', 'b1000000-0000-0000-0000-000000000012')->first();
        self::assertNotNull($rivalGrant);
        self::assertSame('active', $rivalGrant->status);
        self::assertSame($rivalCompanyId, $rivalGrant->company_id);
        self::assertSame('contract', $rivalGrant->scope_kind);
        self::assertSame($context['projectId'], $rivalGrant->scope_project_id);
        self::assertSame($context['contractId'], $rivalGrant->scope_contract_id);
        self::assertSame(['contract.read'], json_decode((string) $rivalGrant->permission_ids, true, 512, JSON_THROW_ON_ERROR));

        Passport::actingAs($rivalUser);
        $denied = $this->get($path)->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_DISPUTE_EVIDENCE_NOT_FOUND');
        self::assertFalse($denied->headers->has('Content-Disposition'));
        self::assertFalse($denied->headers->has('Content-Length'));
        self::assertNotSame('application/octet-stream', $denied->headers->get('Content-Type'));
        foreach ([
            'Synthetic QS dispute evidence.',
            'qs-reduction.pdf',
            $fileVersionId,
            $disputeId,
            (string) $privateVersion->checksum_sha256,
            (string) $privateVersion->object_version_id,
        ] as $privateValue) {
            self::assertStringNotContainsString($privateValue, $denied->getContent());
        }
        self::assertSame(2, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.quantity-dispute.evidence.download.started',
            'payments.ipc.quantity-dispute.evidence.download.completed',
        ])->count());

        $rivalReCompanyId = 'a1000000-0000-0000-0000-000000000005';
        $rivalReAccountId = 'a5000000-0000-0000-0000-000000000008';
        $rivalReUser = User::factory()->create();
        Company::query()->create(['id' => $rivalReCompanyId, 'label' => 'Synthetic rival RE company', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalReAccountId, 'company_id' => $rivalReCompanyId, 'label' => 'Synthetic rival RE account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalReAccountId, 'user_id' => $rivalReUser->id]);
        DB::table('execution_appointments')->insert([
            'id' => 'a8000000-0000-0000-0000-000000000008',
            'project_id' => $context['projectId'],
            'contract_id' => $context['contractId'],
            'company_id' => $rivalReCompanyId,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $rivalAppointment = DB::table('execution_appointments')->where('id', 'a8000000-0000-0000-0000-000000000008')->first();
        self::assertNotNull($rivalAppointment);
        self::assertSame('active', $rivalAppointment->status);
        self::assertSame($context['contractId'], $rivalAppointment->contract_id);
        self::assertSame($rivalReCompanyId, $rivalAppointment->company_id);
        self::assertTrue(now()->between(Carbon::parse($rivalAppointment->effective_from), Carbon::parse($rivalAppointment->effective_until)));
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000013',
            'customer_account_id' => $rivalReAccountId,
            'company_id' => $rivalReCompanyId,
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['payments.ipc.quantity-dispute.re-review'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['disputed']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $rivalReGrant = DB::table('scoped_access_grants')->where('id', 'b1000000-0000-0000-0000-000000000013')->first();
        self::assertNotNull($rivalReGrant);
        self::assertSame('active', $rivalReGrant->status);
        self::assertSame($rivalReCompanyId, $rivalReGrant->company_id);
        self::assertSame('contract', $rivalReGrant->scope_kind);
        self::assertSame($context['projectId'], $rivalReGrant->scope_project_id);
        self::assertSame($context['contractId'], $rivalReGrant->scope_contract_id);
        self::assertSame(['payments.ipc.quantity-dispute.re-review'], json_decode((string) $rivalReGrant->permission_ids, true, 512, JSON_THROW_ON_ERROR));
        self::assertTrue(now()->between(Carbon::parse($rivalReGrant->effective_from), Carbon::parse($rivalReGrant->effective_until)));

        Passport::actingAs($rivalReUser);
        $reDenied = $this->get($path)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_DISPUTE_EVIDENCE_NOT_FOUND')
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertDontSee('Synthetic QS dispute evidence.', false)
            ->assertDontSee('qs-reduction.pdf', false)
            ->assertDontSee($fileVersionId, false)
            ->assertDontSee($disputeId, false)
            ->assertDontSee((string) $privateVersion->checksum_sha256, false)
            ->assertDontSee((string) $privateVersion->object_version_id, false);
        self::assertNotSame('application/octet-stream', $reDenied->headers->get('Content-Type'));
        self::assertSame(2, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.quantity-dispute.evidence.download.started',
            'payments.ipc.quantity-dispute.evidence.download.completed',
        ])->count());
    }

    public function test_contractor_dispute_option_evidence_route_hides_guessed_or_unpinned_file_versions(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['contractorUser']);
        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/contractor-options/'.$context['claimId'].'/lines/aa000000-0000-0000-0000-000000000001/evidence/contractor/af000000-0000-0000-0000-000000000099';

        $this->get($path)->assertNotFound();
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.dispute-option-evidence.download.started')->count());
    }

    public function test_awarded_contractor_can_preview_consultant_inspection_evidence_pinned_to_its_dispute_option(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $fileVersionId = $this->seedContractorDisputeOptionSourceEvidence(
            $context,
            'inspection-evidence',
            $context['consultantCompanyId'],
            $context['qsAccountId'],
        );
        $pin = json_decode((string) DB::table('payment_ipc_claim_lines')
            ->where('id', 'aa000000-0000-0000-0000-000000000001')
            ->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR)[0];
        $this->mock(SiteAcceptedQuantityForPaymentReader::class, function ($mock) use ($context, $pin): void {
            $mock->shouldReceive('findAcceptedQuantity')
                ->once()
                ->with($context['contractId'], 'ab000000-0000-0000-0000-000000000001', 1)
                ->andReturn(new SiteAcceptedQuantityForPayment(
                    'ab000000-0000-0000-0000-000000000001', 1, $context['projectId'], $context['contractId'], 1,
                    'ad000000-0000-0000-0000-000000000001', 1, 'ac000000-0000-0000-0000-000000000001', 1,
                    'A', 'ae000000-0000-0000-0000-000000000001', '9.000000000', 'm3', null, [$pin],
                ));
        });
        $bytes = 'Synthetic private dispute-option source evidence.';

        Passport::actingAs($context['contractorUser']);
        $this->get($this->contractorDisputeOptionEvidencePath($context, $fileVersionId))
            ->assertOk()
            ->assertStreamed()
            ->assertStreamedContent($bytes)
            ->assertHeader('Content-Length', (string) strlen($bytes))
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private');

        $audits = DB::table('payment_ipc_audits')
            ->whereIn('action', [
                'payments.ipc.dispute-option-evidence.download.started',
                'payments.ipc.dispute-option-evidence.download.completed',
            ])
            ->orderBy('action')
            ->get();
        self::assertCount(2, $audits);
        self::assertSame([
            'payments.ipc.dispute-option-evidence.download.completed',
            'payments.ipc.dispute-option-evidence.download.started',
        ], $audits->pluck('action')->all());
        foreach ($audits as $audit) {
            self::assertSame($context['contractorAccountId'], $audit->actor_customer_account_id);
            self::assertSame($context['contractorCompanyId'], $audit->company_id);
            self::assertSame($context['claimId'], $audit->record_id);
            self::assertSame($fileVersionId, json_decode((string) $audit->metadata, true, 512, JSON_THROW_ON_ERROR)['fileVersionId']);
        }
        $completed = $audits->firstWhere('action', 'payments.ipc.dispute-option-evidence.download.completed');
        self::assertSame(strlen($bytes), json_decode((string) $completed->metadata, true, 512, JSON_THROW_ON_ERROR)['bytesSent']);
    }

    public function test_contractor_dispute_option_rejects_inspection_evidence_pinned_to_a_different_company_than_the_accepted_quantity(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $fileVersionId = $this->seedContractorDisputeOptionSourceEvidence(
            $context,
            'inspection-evidence',
            $context['contractorCompanyId'],
            $context['contractorAccountId'],
        );
        $authorizedPin = json_decode((string) DB::table('payment_ipc_claim_lines')
            ->where('id', 'aa000000-0000-0000-0000-000000000001')
            ->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR)[0];
        $authorizedPin['scope']['companyId'] = $context['consultantCompanyId'];
        $this->mock(SiteAcceptedQuantityForPaymentReader::class, function ($mock) use ($context, $authorizedPin): void {
            $mock->shouldReceive('findAcceptedQuantity')
                ->once()
                ->with($context['contractId'], 'ab000000-0000-0000-0000-000000000001', 1)
                ->andReturn(new SiteAcceptedQuantityForPayment(
                    'ab000000-0000-0000-0000-000000000001', 1, $context['projectId'], $context['contractId'], 1,
                    'ad000000-0000-0000-0000-000000000001', 1, 'ac000000-0000-0000-0000-000000000001', 1,
                    'A', 'ae000000-0000-0000-0000-000000000001', '9.000000000', 'm3', null, [$authorizedPin],
                ));
        });

        Passport::actingAs($context['contractorUser']);
        $denied = $this->get($this->contractorDisputeOptionEvidencePath($context, $fileVersionId))
            ->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_DISPUTE_OPTION_EVIDENCE_NOT_FOUND')
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertDontSee($fileVersionId, false)
            ->assertDontSee('Synthetic private dispute-option source evidence.', false);
        self::assertNotSame('application/octet-stream', $denied->headers->get('Content-Type'));
        self::assertSame(0, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.dispute-option-evidence.download.started',
            'payments.ipc.dispute-option-evidence.download.completed',
        ])->count());
    }

    public function test_contractor_dispute_option_evidence_rejects_a_foreign_company_shop_drawing_without_audit(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $foreignCompanyId = 'a1000000-0000-0000-0000-000000000006';
        $foreignAccountId = 'a5000000-0000-0000-0000-000000000009';
        Company::query()->create([
            'id' => $foreignCompanyId,
            'label' => 'Synthetic non-awarded contractor',
            'company_types' => ['Contractor'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => $foreignAccountId,
            'company_id' => $foreignCompanyId,
            'label' => 'Synthetic non-awarded contractor account',
            'status' => 'active',
            'record_version' => 1,
        ]);
        $fileVersionId = $this->seedContractorDisputeOptionSourceEvidence(
            $context,
            'shop-drawing',
            $foreignCompanyId,
            $foreignAccountId,
        );
        $pinnedEvidence = json_decode((string) DB::table('payment_ipc_claim_lines')
            ->where('id', 'aa000000-0000-0000-0000-000000000001')
            ->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($fileVersionId, $pinnedEvidence[0]['fileVersionId']);

        Passport::actingAs($context['contractorUser']);
        $denied = $this->get($this->contractorDisputeOptionEvidencePath($context, $fileVersionId))
            ->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_DISPUTE_OPTION_EVIDENCE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertDontSee($fileVersionId, false)
            ->assertDontSee('Synthetic private dispute-option source evidence.', false);
        self::assertNotSame('application/octet-stream', $denied->headers->get('Content-Type'));
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.dispute-option-evidence.download.started')->count());
    }

    public function test_contractor_dispute_option_evidence_rejects_a_tampered_source_binding_before_stream_open_or_audit(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $fileVersionId = $this->seedContractorDisputeOptionSourceEvidence(
            $context,
            'shop-drawing',
            $context['contractorCompanyId'],
            $context['contractorAccountId'],
            pinMismatch: 'checksum',
        );
        $metadata = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($metadata);
        self::assertSame($context['projectId'], $metadata->project_id);
        self::assertSame($context['contractId'], $metadata->scope_contract_id);
        self::assertSame($context['contractorCompanyId'], $metadata->uploader_company_id);
        self::assertSame('shop-drawing', $metadata->owning_record_type);

        $lineRefs = json_decode((string) DB::table('payment_ipc_claim_lines')
            ->where('id', 'aa000000-0000-0000-0000-000000000001')
            ->value('evidence_refs'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($fileVersionId, $lineRefs[0]['fileVersionId']);
        self::assertNotSame($metadata->checksum_sha256, $lineRefs[0]['checksumSha256']);

        $store = new class implements PrivateEvidenceObjectStore
        {
            public int $openCount = 0;

            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                $this->openCount++;

                return false;
            }

            public function discardUncommitted(string $objectVersionId): void {}
        };
        app()->instance(PrivateEvidenceObjectStore::class, $store);

        Passport::actingAs($context['contractorUser']);
        $denied = $this->get($this->contractorDisputeOptionEvidencePath($context, $fileVersionId))
            ->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_DISPUTE_OPTION_EVIDENCE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.filename')
            ->assertJsonMissingPath('error.file_id')
            ->assertJsonMissingPath('error.media_type')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.checksum_sha256')
            ->assertJsonMissingPath('error.storage_locator')
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertDontSee($fileVersionId, false)
            ->assertDontSee((string) $metadata->file_id, false)
            ->assertDontSee((string) $metadata->filename, false)
            ->assertDontSee((string) $metadata->object_version_id, false)
            ->assertDontSee((string) $metadata->checksum_sha256, false)
            ->assertDontSee('Synthetic private dispute-option source evidence.', false);

        self::assertNotSame('application/octet-stream', $denied->headers->get('Content-Type'));
        self::assertSame(0, $store->openCount);
        self::assertSame(0, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.dispute-option-evidence.download.started',
            'payments.ipc.dispute-option-evidence.download.completed',
        ])->count());
    }

    /** @param array{contractId:string,claimId:string,projectId:string,contractorCompanyId:string,contractorAccountId:string,contractorUser:User,qsUser:User,qsAccountId:string,ownerAccountId:string,consultantCompanyId:string} $context */
    private function seedContractorDisputeOptionSourceEvidence(array $context, string $ownerRecordType, string $ownerCompanyId, string $uploaderAccountId, ?string $pinMismatch = null): string
    {
        $lineId = 'aa000000-0000-0000-0000-000000000001';
        $fileVersionId = $ownerRecordType === 'inspection-evidence'
            ? 'af000000-0000-4000-8000-000000000041'
            : 'af000000-0000-4000-8000-000000000042';
        $fileId = $ownerRecordType === 'inspection-evidence'
            ? 'af000000-0000-4000-8000-000000000043'
            : 'af000000-0000-4000-8000-000000000044';
        $objectVersionId = 'ipc-dispute-option-source-'.$fileVersionId;
        $bytes = 'Synthetic private dispute-option source evidence.';
        $checksum = hash('sha256', $bytes);
        $pinnedChecksum = $pinMismatch === 'checksum' ? str_repeat('0', 64) : $checksum;
        $scope = ['projectId' => $context['projectId'], 'companyId' => $ownerCompanyId, 'contractId' => $context['contractId']];
        $owner = [
            'recordType' => $ownerRecordType,
            'recordId' => $ownerRecordType === 'inspection-evidence' ? 'ad000000-0000-0000-0000-000000000001' : 'bb000000-0000-4000-8000-000000000041',
            'businessVersion' => 1,
        ];

        Storage::disk('local')->put('controlled-evidence/originals/'.$objectVersionId, $bytes, ['visibility' => 'private']);
        self::assertTrue(Storage::disk('local')->setVisibility('controlled-evidence/originals/'.$objectVersionId, 'private'));
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.$fileVersionId,
            'file_version_id' => $fileVersionId,
            'file_id' => $fileId,
            'filename' => 'dispute-option-source-evidence.pdf',
            'media_type' => 'application/pdf',
            'uploader_actor_id' => $uploaderAccountId,
            'uploader_company_id' => $ownerCompanyId,
            'server_recorded_at' => now(),
            'object_version_id' => $objectVersionId,
            'checksum_sha256' => $checksum,
            'project_id' => $context['projectId'],
            'scope_company_id' => $ownerCompanyId,
            'scope_contract_id' => $context['contractId'],
            'scope_tender_id' => null,
            'owning_record_type' => $owner['recordType'],
            'owning_record_id' => $owner['recordId'],
            'owning_business_version' => $owner['businessVersion'],
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'evidence_kind' => null,
            'expires_at' => null,
            'created_at' => now(),
        ]);
        DB::table('payment_ipc_claim_lines')->where('id', $lineId)->update([
            'evidence_refs' => json_encode([[
                'fileVersionId' => $fileVersionId,
                'fileId' => $fileId,
                'objectVersionId' => $objectVersionId,
                'checksumSha256' => $pinnedChecksum,
                'scope' => $scope,
                'owningBusinessVersion' => $owner,
            ]], JSON_THROW_ON_ERROR),
        ]);
        DB::table('contracts')->where('id', $context['contractId'])->update([
            'payment_quantity_dispute_contractor_action' => 'payments.ipc.quantity-dispute.submit',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000014',
            'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'],
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['payments.ipc.quantity-dispute.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity is eight.',
        ], ['Idempotency-Key' => 'contractor-dispute-option-preview-'.$fileVersionId])->assertCreated();

        return $fileVersionId;
    }

    /** @param array{contractId:string,claimId:string} $context */
    private function contractorDisputeOptionEvidencePath(array $context, string $fileVersionId): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/contractor-options/'.$context['claimId'].'/lines/aa000000-0000-0000-0000-000000000001/evidence/contractor/'.$fileVersionId;
    }

    public function test_rival_contractor_with_exact_contract_dispute_grant_cannot_fetch_awarded_contractors_pinned_dispute_option_evidence(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $lineId = 'aa000000-0000-0000-0000-000000000001';
        DB::table('contracts')->where('id', $context['contractId'])->update([
            'payment_quantity_dispute_contractor_action' => 'payments.ipc.quantity-dispute.submit',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000010', 'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'], 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['payments.ipc.quantity-dispute.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'], 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        Passport::actingAs($context['qsUser']);
        $fileVersionId = (string) $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('awarded-contractor-dispute-option.pdf', 'Synthetic pinned dispute-option evidence.'),
        ], ['Idempotency-Key' => 'fe000000-0000-4000-8000-000000000006'])
            ->assertCreated()
            ->json('data.fileVersionId');
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity is eight.',
            'lineDecisions' => [[
                'claimLineId' => $lineId,
                'certifiedQuantity' => '8.000000000',
                'reductionReason' => 'Measured quantity is eight.',
                'evidenceFileVersionIds' => [$fileVersionId],
            ]],
        ], ['Idempotency-Key' => 'rival-dispute-option-evidence-decision-001'])->assertCreated();

        Passport::actingAs($context['contractorUser']);
        $this->getJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/contractor-queue')
            ->assertOk()
            ->assertJsonPath('data.options.0.claimId', $context['claimId'])
            ->assertJsonPath('data.options.0.qsEvidenceFileVersionIds.0', $fileVersionId);

        $rivalCompanyId = 'a1000000-0000-0000-0000-000000000004';
        $rivalAccountId = 'a5000000-0000-0000-0000-000000000007';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic rival contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic rival account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000011', 'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId, 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['payments.ipc.quantity-dispute.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'], 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/contractor-options/'.$context['claimId'].'/lines/'.$lineId.'/evidence/qs/'.$fileVersionId;
        Passport::actingAs($rivalUser);
        $denied = $this->get($path)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'IPC_DISPUTE_OPTION_EVIDENCE_NOT_FOUND')
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertDontSee('Synthetic pinned dispute-option evidence.', false)
            ->assertDontSee('awarded-contractor-dispute-option.pdf', false)
            ->assertDontSee($fileVersionId, false)
            ->assertDontSee($context['claimId'], false);
        self::assertNotSame('application/octet-stream', $denied->headers->get('Content-Type'));
        self::assertSame(0, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.dispute-option-evidence.download.started',
            'payments.ipc.dispute-option-evidence.download.completed',
        ])->count());
    }

    public function test_contractor_dispute_option_evidence_does_not_audit_an_unstatable_private_stream(): void
    {
        Storage::fake('local');
        $context = $this->seedSubmittedClaim();
        $lineId = 'aa000000-0000-0000-0000-000000000001';
        DB::table('contracts')->where('id', $context['contractId'])->update([
            'payment_quantity_dispute_contractor_action' => 'payments.ipc.quantity-dispute.submit',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'b1000000-0000-0000-0000-000000000010', 'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'], 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['payments.ipc.quantity-dispute.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $context['projectId'],
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'], 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $context['ownerAccountId'],
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        Passport::actingAs($context['qsUser']);
        $fileVersionId = (string) $this->post('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/lines/'.$lineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('dispute-source-evidence.pdf', 'Synthetic dispute source evidence.'),
        ], ['Idempotency-Key' => 'fe000000-0000-4000-8000-000000000007'])
            ->assertCreated()
            ->json('data.fileVersionId');
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity is eight.',
            'lineDecisions' => [[
                'claimLineId' => $lineId,
                'certifiedQuantity' => '8.000000000',
                'reductionReason' => 'Measured quantity is eight.',
                'evidenceFileVersionIds' => [$fileVersionId],
            ]],
        ], ['Idempotency-Key' => 'dispute-source-unstatable-decision-001'])->assertCreated();

        if (! in_array('unstatable-payment-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-payment-evidence', UnstatablePaymentEvidenceStream::class);
        }
        UnstatablePaymentEvidenceStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-payment-evidence://source', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });

        Passport::actingAs($context['contractorUser']);
        $path = '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-quantity-disputes/contractor-options/'.$context['claimId'].'/lines/'.$lineId.'/evidence/qs/'.$fileVersionId;
        $response = $this->get($path)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee('Synthetic dispute source evidence.', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length');
        self::assertNotSame('application/octet-stream', $response->headers->get('Content-Type'));
        self::assertSame(1, UnstatablePaymentEvidenceStream::$closeCount);
        self::assertSame(0, DB::table('payment_ipc_audits')->whereIn('action', [
            'payments.ipc.dispute-option-evidence.download.started',
            'payments.ipc.dispute-option-evidence.download.completed',
        ])->count());
    }

    public function test_owner_queue_lists_only_re_certified_uninstructed_quantities_without_financial_data(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context, true);

        Passport::actingAs($context['ownerUser']);
        $this->getJson($this->ownerQueuePath($context))
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.0.claimId', $context['claimId'])
            ->assertJsonPath('data.0.certifiedQuantity', '9.000000000')
            ->assertJsonPath('data.0.lines.0.claimLineId', 'aa000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.0.lines.0.acceptedQuantityRef', [
                'recordType' => 'accepted-quantity',
                'recordId' => 'ab000000-0000-0000-0000-000000000001',
                'businessVersion' => 1,
            ])
            ->assertJsonPath('data.0.lines.0.remainingClaimableQuantity', '0.000000000')
            ->assertJsonPath('data.0.lines.0.qsLineDecision', [
                'certifiedQuantity' => '9.000000000',
                'measuredQuantity' => '9.500000000',
                'reductionReason' => null,
            ])
            ->assertJsonMissingPath('data.0.amount')
            ->assertJsonMissingPath('data.0.bankEvidence')
            ->assertJsonMissingPath('data.0.submittedByCustomerAccountId')
            ->assertJsonMissingPath('data.0.qsCustomerAccountId')
            ->assertJsonMissingPath('data.0.reCustomerAccountId');

        Passport::actingAs($context['qsUser']);
        $this->getJson($this->ownerQueuePath($context))->assertForbidden()->assertHeader('Cache-Control', 'no-store, private');

        Passport::actingAs($context['ownerUser']);
        $this->postJson($this->ownerCommandPath($context), $this->ownerCommand($context, 'a4000000-0000-4000-8000-000000000099', 'owner-queue-approve-001'), ['Idempotency-Key' => 'a4000000-0000-4000-8000-000000000099'])
            ->assertAccepted()
            ->assertJsonPath('data.status', 'OwnerApproved')
            ->assertJsonPath('data.paymentStatus', 'Unpaid')
            ->assertJsonPath('data.paymentAvailability.status', 'Unavailable')
            ->assertJsonMissingPath('data.amount');

        $this->getJson($this->ownerQueuePath($context))->assertOk()->assertExactJson(['data' => []]);
    }

    public function test_owner_queue_and_instruction_deny_an_owner_actor_who_made_the_qs_or_re_decision(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);

        foreach ([
            ['role' => 'qs', 'commandId' => 'b9000000-0000-0000-0000-000000000101'],
            ['role' => 're', 'commandId' => 'b9000000-0000-0000-0000-000000000102'],
        ] as $case) {
            if ($case['role'] === 'qs') {
                DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $context['claimId'])
                    ->update(['qs_customer_account_id' => $context['ownerAccountId']]);
            } else {
                DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $context['claimId'])
                    ->update(['qs_customer_account_id' => $context['qsAccountId']]);
                DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $context['claimId'])
                    ->update(['re_customer_account_id' => $context['ownerAccountId']]);
            }

            Passport::actingAs($context['ownerUser']);
            $this->getJson($this->ownerQueuePath($context))
                ->assertOk()
                ->assertExactJson(['data' => []]);

            $this->postJson(
                $this->ownerCommandPath($context),
                $this->ownerCommand($context, $case['commandId'], 'owner-overlap-'.$case['role']),
            )->assertForbidden();
            $this->assertNoOwnerWrites();
        }
    }

    public function test_owner_queue_marks_legacy_qs_decisions_without_line_breakdown(): void
    {
        $context = $this->seedSubmittedClaim();
        $this->certifyThroughResidentEngineer($context);

        Passport::actingAs($context['ownerUser']);
        $this->getJson($this->ownerQueuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.qsLineDecision', null);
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
            ->assertHeader('Cache-Control', 'no-store, private')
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
            ->assertJsonPath('data.reductionReason', null)
            ->assertJsonPath('data.lines.0.measuredQuantity', null);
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
            ->assertJsonPath('data.0.lines.0.acceptedQuantityRef', [
                'recordType' => 'accepted-quantity',
                'recordId' => 'ab000000-0000-0000-0000-000000000001',
                'businessVersion' => 1,
            ])
            ->assertJsonPath('data.0.lines.0.acceptedQuantity', '9.000000000')
            ->assertJsonPath('data.0.lines.0.unit', 'm3')
            ->assertJsonPath('data.0.lines.0.submittedQuantity', '9.000000000')
            ->assertJsonMissingPath('data.0.contractorCompanyId')
            ->assertJsonMissingPath('data.0.submittedByCustomerAccountId')
            ->assertJsonMissingPath('data.0.lines.0.evidenceRefs')
            ->assertJsonMissingPath('data.0.lines.0.storageLocator');
    }

    public function test_contract_read_scoped_qs_history_retains_exact_immutable_results_after_contract_version_changes(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '8.000000000',
            'reductionReason' => 'Measured quantity supports eight units.',
            'lineDecisions' => [[
                'claimLineId' => 'aa000000-0000-0000-0000-000000000001',
                'certifiedQuantity' => '8.000000000',
                'measuredQuantity' => '8.500000000',
                'reductionReason' => 'Measured quantity supports eight units.',
            ]],
        ], ['Idempotency-Key' => 'qs-history-decision-001'])->assertCreated();

        $this->getJson($this->qsHistoryPath($context))
            ->assertOk()
            ->assertJsonPath('data.items.0.lines.0.measuredQuantity', '8.500000000')
            ->assertJsonPath('data.items.0.lines.0.certifiedQuantity', '8.000000000')
            ->assertJsonPath('data.items.0.lines.0.reductionReason', 'Measured quantity supports eight units.');

        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000099',
            'customer_account_id' => 'a5000000-0000-0000-0000-000000000005',
            'company_id' => 'a1000000-0000-0000-0000-000000000002',
            'role_id' => 'owner-ceo',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => 'a2000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000005',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        $olderAt = now()->subMinute();
        for ($index = 1; $index <= 100; $index++) {
            $claimId = sprintf('a4100000-0000-0000-0000-%012d', $index);
            DB::table('payment_ipc_claims')->insert([
                'id' => $claimId,
                'project_id' => 'a2000000-0000-0000-0000-000000000001',
                'contract_id' => $context['contractId'],
                'contract_business_version' => 1,
                'contractor_company_id' => 'a1000000-0000-0000-0000-000000000001',
                'submitted_by_customer_account_id' => 'a5000000-0000-0000-0000-000000000001',
                'state' => 'submitted',
                'business_version' => 1,
                'submitted_at' => $olderAt,
                'created_at' => $olderAt,
                'updated_at' => $olderAt,
            ]);
            DB::table('payment_ipc_claim_lines')->insert([
                'id' => sprintf('aa100000-0000-0000-0000-%012d', $index),
                'claim_id' => $claimId,
                'site_accepted_quantity_id' => sprintf('ab100000-0000-0000-0000-%012d', $index),
                'site_quantity_business_version' => 1,
                'site_grade_decision_id' => sprintf('ac100000-0000-0000-0000-%012d', $index),
                'site_grade' => 'A',
                'site_inspection_request_id' => sprintf('ad100000-0000-0000-0000-%012d', $index),
                'contract_work_item_id' => sprintf('ae100000-0000-0000-0000-%012d', $index),
                'contract_business_version' => 1,
                'accepted_quantity' => '9.000000000',
                'claimed_quantity' => '8.000000000',
                'unit' => 'm3',
                'condition_snapshot' => null,
                'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
                'created_at' => $olderAt,
                'updated_at' => $olderAt,
            ]);
            DB::table('payment_ipc_claim_qs_decisions')->insert([
                'id' => sprintf('af100000-0000-0000-0000-%012d', $index),
                'claim_id' => $claimId,
                'contract_id' => $context['contractId'],
                'target_business_version' => 1,
                'target_concurrency_version' => 1,
                'certified_quantity' => '8.000000000',
                'reduction_reason' => null,
                'qs_customer_account_id' => 'a5000000-0000-0000-0000-000000000002',
                'business_version' => 1,
                'decided_at' => $olderAt,
                'created_at' => $olderAt,
                'updated_at' => $olderAt,
            ]);
        }

        DB::table('contracts')->where('id', $context['contractId'])->update(['business_version' => 2]);
        Passport::actingAs($context['ownerUser']);
        $this->getJson($this->qsHistoryPath($context))
            ->assertOk()
            ->assertJsonPath('data.page', 1)
            ->assertJsonPath('data.pageSize', 100)
            ->assertJsonCount(100, 'data.items')
            ->assertJsonPath('data.hasNext', true)
            ->assertJsonPath('data.hasPrevious', false)
            ->assertJsonPath('data.items.0.claimRef', [
                'recordType' => 'ipc-version',
                'recordId' => $context['claimId'],
                'businessVersion' => 1,
            ])
            ->assertJsonPath('data.items.0.contractRef.businessVersion', 1)
            ->assertJsonPath('data.items.0.claimBusinessVersion', 1)
            ->assertJsonPath('data.items.0.status', 'qs-certified')
            ->assertJsonPath('data.items.0.certifiedQuantity', '8.000000000')
            ->assertJsonPath('data.items.0.reductionReason', 'Measured quantity supports eight units.')
            ->assertJsonPath('data.items.0.lines.0.claimLineId', 'aa000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.lines.0.certifiedQuantity', '8.000000000')
            ->assertJsonPath('data.items.0.lines.0.reductionReason', 'Measured quantity supports eight units.')
            ->assertJsonPath('data.items.0.lines.0.acceptedQuantityRef', [
                'recordType' => 'accepted-quantity',
                'recordId' => 'ab000000-0000-0000-0000-000000000001',
                'businessVersion' => 1,
            ])
            ->assertJsonMissingPath('data.items.0.qsCustomerAccountId')
            ->assertJsonMissingPath('data.items.0.paymentAmount')
            ->assertJsonMissingPath('data.items.0.storageLocator');

        $this->getJson($this->qsHistoryPath($context).'?page=2')
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.page', 2)
            ->assertJsonPath('data.hasPrevious', true)
            ->assertJsonPath('data.hasNext', false)
            ->assertJsonPath('data.items.0.claimRef.recordId', 'a4100000-0000-0000-0000-000000000100')
            ->assertJsonPath('data.items.0.lines.0.certifiedQuantity', null)
            ->assertJsonPath('data.items.0.lines.0.reductionReason', null);
        $this->getJson($this->qsHistoryPath($context).'?page=3')
            ->assertOk()
            ->assertExactJson(['data' => ['items' => [], 'page' => 3, 'pageSize' => 100, 'hasNext' => false, 'hasPrevious' => true]]);
        $this->getJson($this->qsHistoryPath($context).'?page=0')->assertBadRequest();

        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000099')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($this->qsHistoryPath($context))->assertNotFound();
        $this->getJson('/api/v1/contracts/a3000000-0000-0000-0000-000000000099/payment-ipc-claims/qs-history')->assertNotFound();
    }

    public function test_qs_queue_denies_a_revoked_contract_grant_or_execution_appointment(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);

        DB::table('scoped_access_grants')->where('id', $context['grantId'])->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($this->queuePath($context))->assertForbidden()->assertHeader('Cache-Control', 'no-store, private')->assertJsonPath('error.code', 'FORBIDDEN');

        DB::table('scoped_access_grants')->where('id', $context['grantId'])->update(['status' => 'active', 'revoked_at' => null]);
        DB::table('execution_appointments')->where('contract_id', $context['contractId'])->update(['status' => 'revoked']);
        $this->getJson($this->queuePath($context))->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');
    }

    public function test_qs_queue_includes_the_exact_signed_contract_item_baseline_without_financial_fields(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);

        $this->getJson($this->queuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.contractBaseline.itemCode', 'STR-001')
            ->assertJsonPath('data.0.lines.0.contractBaseline.description', 'Cast reinforced concrete to the approved foundation dimensions.')
            ->assertJsonPath('data.0.lines.0.contractBaseline.discipline', 'Structural')
            ->assertJsonPath('data.0.lines.0.contractBaseline.contractedQuantity', '25.000000000')
            ->assertJsonPath('data.0.lines.0.contractBaseline.unit', 'm3')
            ->assertJsonPath('data.0.lines.0.contractBaseline.termsFileVersionId', 'a7000000-0000-0000-0000-000000000001')
            ->assertJsonMissingPath('data.0.lines.0.contractBaseline.unitRate')
            ->assertJsonMissingPath('data.0.amount')
            ->assertJsonMissingPath('data.0.paymentStatus');
    }

    public function test_qs_queue_shows_only_prior_exact_line_qs_certifications_before_current_submission(): void
    {
        $context = $this->seedSubmittedClaim();
        $priorClaimId = 'a4000000-0000-0000-0000-000000000002';
        $priorLineId = 'aa000000-0000-0000-0000-000000000002';
        $decisionId = 'ac100000-0000-0000-0000-000000000001';
        $decidedAt = now()->subMinute();

        DB::table('payment_ipc_claims')->insert([
            'id' => $priorClaimId,
            'project_id' => 'a2000000-0000-0000-0000-000000000001',
            'contract_id' => $context['contractId'],
            'contract_business_version' => 1,
            'contractor_company_id' => $context['contractorCompanyId'],
            'submitted_by_customer_account_id' => $context['contractorAccountId'],
            'state' => 'submitted',
            'business_version' => 1,
            'submitted_at' => now()->subHours(2),
            'created_at' => now()->subHours(2),
            'updated_at' => now()->subHours(2),
        ]);
        DB::table('payment_ipc_claim_lines')->insert([
            'id' => $priorLineId,
            'claim_id' => $priorClaimId,
            'site_accepted_quantity_id' => 'ab000000-0000-0000-0000-000000000001',
            'site_quantity_business_version' => 1,
            'site_grade_decision_id' => 'ac000000-0000-0000-0000-000000000001',
            'site_grade' => 'A',
            'site_inspection_request_id' => 'ad000000-0000-0000-0000-000000000001',
            'contract_work_item_id' => 'ae000000-0000-0000-0000-000000000001',
            'contract_business_version' => 1,
            'accepted_quantity' => '9.000000000',
            'claimed_quantity' => '4.000000000',
            'unit' => 'm3',
            'condition_snapshot' => null,
            'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'created_at' => $decidedAt,
            'updated_at' => $decidedAt,
        ]);
        DB::table('payment_ipc_claim_qs_decisions')->insert([
            'id' => $decisionId,
            'claim_id' => $priorClaimId,
            'contract_id' => $context['contractId'],
            'target_business_version' => 1,
            'target_concurrency_version' => 1,
            'certified_quantity' => '4.000000000',
            'reduction_reason' => null,
            'qs_customer_account_id' => 'a5000000-0000-0000-0000-000000000002',
            'business_version' => 1,
            'decided_at' => $decidedAt,
            'created_at' => $decidedAt,
            'updated_at' => $decidedAt,
        ]);
        DB::table('payment_ipc_claim_qs_line_decisions')->insert([
            'id' => 'ac100000-0000-0000-0000-000000000002',
            'decision_id' => $decisionId,
            'claim_id' => $priorClaimId,
            'claim_line_id' => $priorLineId,
            'target_business_version' => 1,
            'claimed_quantity' => '4.000000000',
            'certified_quantity' => '3.500000000',
            'reduction_reason' => 'Measured short quantity.',
            'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'qs_customer_account_id' => 'a5000000-0000-0000-0000-000000000002',
            'decided_at' => $decidedAt,
            'created_at' => $decidedAt,
            'updated_at' => $decidedAt,
        ]);

        Passport::actingAs($context['qsUser']);
        $this->getJson($this->queuePath($context))
            ->assertOk()
            ->assertJsonPath('data.0.lines.0.maximumSupportedQuantity', '5.000000000')
            ->assertJsonPath('data.0.lines.0.previouslyQsCertifiedQuantity', '3.500000000');

        $this->postJson('/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:qs-certify', [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
            'lineDecisions' => [[
                'claimLineId' => 'aa000000-0000-0000-0000-000000000001',
                'certifiedQuantity' => '9.000000000',
            ]],
        ], ['Idempotency-Key' => 'qs-unsupported-excess-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'QS_UNSUPPORTED_EXCESS');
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

    public function test_each_certification_and_dispute_step_answers_a_repeated_request_with_its_first_result(): void
    {
        $context = $this->seedSubmittedClaim();
        $versions = ['expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1];
        $contractPath = '/api/v1/contracts/'.$context['contractId'];

        Passport::actingAs($context['qsUser']);
        $this->assertRepeatedRequestReplays($this->commandPath($context), [...$versions, 'qsQuantity' => '9.000000000'], 'repeat-qs-certify-001');
        Passport::actingAs($context['reUser']);
        $this->assertRepeatedRequestReplays($this->reCommandPath($context), $versions, 'repeat-re-certify-001');
        Passport::actingAs($context['ownerUser']);
        $this->assertRepeatedRequestReplays(
            $contractPath.'/payment-ipc-claims/'.$context['claimId'].'/owner-dispute',
            [...$versions, 'reason' => 'Please review the certified quantity.'],
            'repeat-owner-dispute-001',
        );
        Passport::actingAs($context['reUser']);
        $this->assertRepeatedRequestReplays(
            $contractPath.'/payment-ipc-owner-disputes/'.DB::table('payment_ipc_owner_disputes')->value('id').'/re-review',
            [...$versions, 'responseReason' => 'The certified quantity matches the site record.'],
            'repeat-re-review-001',
        );

        Passport::actingAs($context['ownerUser']);
        $instruction = $this->ownerCommand($context, 'b9000000-0000-0000-0000-000000000090', 'repeat.owner.instruction');
        $this->postJson($this->ownerCommandPath($context), $instruction)->assertStatus(202);
        $this->postJson($this->ownerCommandPath($context), $instruction)->assertSuccessful();
        self::assertSame(1, DB::table('payment_ipc_claim_owner_instructions')->count());
    }

    public function test_a_repeated_return_to_the_quantity_surveyor_answers_with_its_first_result(): void
    {
        $context = $this->seedSubmittedClaim();
        Passport::actingAs($context['qsUser']);
        $this->postJson($this->commandPath($context), [
            'expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'qsQuantity' => '9.000000000',
        ], ['Idempotency-Key' => 'repeat-return-qs-001'])->assertCreated();

        Passport::actingAs($context['reUser']);
        $this->assertRepeatedRequestReplays($this->reReturnPath($context), [
            'expectedBusinessVersion' => 1, 'expectedConcurrencyVersion' => 1, 'comments' => 'Please check the measured quantity again.',
        ], 'repeat-return-to-qs-001');
        self::assertSame(1, DB::table('payment_ipc_claim_re_returns')->count());
    }

    /** @param array<string,mixed> $body */
    private function assertRepeatedRequestReplays(string $path, array $body, string $key): void
    {
        $eventId = $this->postJson($path, $body, ['Idempotency-Key' => $key])->assertCreated()->json('data.eventId');
        self::assertIsString($eventId);
        $this->postJson($path, $body, ['Idempotency-Key' => $key])->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.eventId', $eventId);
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

    public function test_variation_proposal_and_separate_approvals_remain_outside_ipc_until_work_start_source_exists(): void
    {
        $context = $this->seedSubmittedClaim();
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000004')->update([
            'permission_ids' => json_encode(['contract.read', 'payments.ipc.re-certify', 'payments.variation-order.propose', 'payments.variation-order.re-scope-approve'], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
        ]);
        DB::table('scoped_access_grants')->where('id', $context['ownerGrantId'])->update([
            'permission_ids' => json_encode(['contract.read', 'ipc.owner-approve', 'payments.variation-order.owner-value-approve'], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
        ]);
        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000020', 'customer_account_id' => $context['contractorAccountId'],
            'company_id' => $context['contractorCompanyId'], 'role_id' => 'contractor-site-manager',
            'permission_ids' => ['contract.read', 'payments.variation-order.propose'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => 'a2000000-0000-0000-0000-000000000001',
            'scope_tender_id' => null, 'scope_contract_id' => $context['contractId'], 'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(), 'grantor_customer_account_id' => 'a5000000-0000-0000-0000-000000000003',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        $proposal = [
            'command' => [
                'commandId' => 'b9000000-0000-0000-0000-000000000020', 'commandType' => 'payments.variation-order.raise',
                'contractBusinessVersion' => 1, 'workItemId' => 'ae000000-0000-0000-0000-000000000001',
                'origin' => 'Synthetic field condition', 'reason' => 'The issued detail conflicts with the verified existing condition.',
                'changedScope' => 'Revise the foundation edge detail within the referenced work item.',
                'estimatedValue' => '12500.75', 'currency' => 'EGP', 'timeImpact' => 'Three calendar days as entered by the proposer.',
                'evidenceFileVersionIds' => ['a7000000-0000-0000-0000-000000000011'],
            ],
        ];
        $path = '/api/v1/contracts/'.$context['contractId'].'/variation-orders';
        Passport::actingAs($context['contractorUser']);
        $created = $this->postJson($path, $proposal)->assertCreated()->assertJsonPath('data.state', 'proposed');
        $variationId = $created->json('data.reference.recordId');
        $this->postJson($path, $proposal)->assertOk()->assertJsonPath('data.outcome', 'historical-result');

        $revision = ['command' => [
            'commandId' => 'b9000000-0000-0000-0000-000000000023', 'commandType' => 'payments.variation-order.revise',
            'target' => ['recordType' => 'variation-order', 'recordId' => $variationId, 'businessVersion' => 1],
            'contractBusinessVersion' => 1, 'origin' => 'Synthetic revised field condition',
            'reason' => 'The exact proposal was clarified before decisions.',
            'changedScope' => 'Revise the foundation edge detail within the same referenced work item.',
            'estimatedValue' => '12600.00', 'currency' => 'EGP', 'timeImpact' => 'Four calendar days as entered by the proposer.',
            'evidenceFileVersionIds' => ['a7000000-0000-0000-0000-000000000012'],
        ]];
        $revisePath = $path.'/'.$variationId.'/commands:revise';
        Passport::actingAs($context['contractorUser']);
        $this->postJson($revisePath, $revision)->assertCreated()->assertJsonPath('data.reference.businessVersion', 2);
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000020')->update([
            'status' => 'revoked', 'revoked_at' => now(),
        ]);
        $this->postJson($revisePath, $revision)->assertForbidden();
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000020')->update([
            'status' => 'active', 'revoked_at' => null,
        ]);
        $this->postJson($revisePath, $revision)->assertOk()->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.reference.businessVersion', 2);

        $decisionBase = ['target' => ['recordType' => 'variation-order', 'recordId' => $variationId, 'businessVersion' => 2], 'contractBusinessVersion' => 1, 'decision' => 'approved', 'rationale' => 'Synthetic exact-version review.'];
        $reScopeCommand = ['command' => $decisionBase + [
            'commandId' => 'b9000000-0000-0000-0000-000000000021', 'commandType' => 'payments.variation-order.re-scope-decision',
        ]];
        Passport::actingAs($context['reUser']);
        $this->postJson($path.'/'.$variationId.'/commands:re-scope', $reScopeCommand)->assertStatus(202)->assertJsonPath('data.state', 're-scope-approved');
        $ownerValueCommand = ['command' => $decisionBase + [
            'commandId' => 'b9000000-0000-0000-0000-000000000022', 'commandType' => 'payments.variation-order.owner-value-decision',
        ]];
        Passport::actingAs($context['ownerUser']);
        $this->postJson($path.'/'.$variationId.'/commands:owner-value', $ownerValueCommand)->assertStatus(202)->assertJsonPath('data.state', 'approvals-recorded-work-start-unverified');
        $decisionNotice = DB::table('project_notifications')->where('source_type', PaymentVariationOrderDecisionNoticeResolver::SOURCE_TYPE)
            ->where('recipient_customer_account_id', $context['contractorAccountId'])->first();
        self::assertNotNull($decisionNotice);
        $contractorInbox = app(ProjectNotifications::class)->list($context['contractorUser'], $context['projectId']);
        self::assertSame('ready', $contractorInbox['status']);
        self::assertContains([
            'id' => $decisionNotice->id,
            'code' => 'payment-variation-order-decision-recorded',
            'targetPath' => '/dashboard/projects/'.$context['projectId'].'/contracts/'.$context['contractId'].'/payments#variation-order-'.$variationId,
            'readAt' => null,
            'occurredAt' => $decisionNotice->occurred_at,
        ], $contractorInbox['items']);
        self::assertSame(2, DB::table('project_notifications')->where('source_type', PaymentVariationOrderDecisionNoticeResolver::SOURCE_TYPE)
            ->where('recipient_customer_account_id', $context['contractorAccountId'])->count());
        $this->getJson($path)->assertOk()
            ->assertJsonStructure(['data' => ['workItems' => [['id', 'itemCode', 'description']]]])
            ->assertJsonPath('data.items.0.versions.1.estimatedValue', '12600.00')
            ->assertJsonPath('data.items.0.versions.1.paymentEligibility', 'unavailable-work-start-source-not-configured')
            ->assertJsonMissingPath('data.items.0.versions.1.approvedValue')
            ->assertJsonMissingPath('data.items.0.versions.1.actorCustomerAccountId');
        Passport::actingAs($context['reUser']);
        $this->getJson($path)->assertOk()->assertJsonPath('data.items.0.variationOrderId', $variationId)
            ->assertJsonStructure(['data' => ['workItems' => [['id', 'itemCode', 'description']]]]);
        DB::table('contracts')->where('id', $context['contractId'])->update(['business_version' => 2]);
        $this->getJson($path)->assertOk()
            ->assertJsonPath('data.items.0.contractBusinessVersion', 1)
            ->assertJsonPath('data.items.0.versions.1.contractBusinessVersion', 1);
        Passport::actingAs($context['contractorUser']);
        $this->postJson($path, $proposal)->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        Passport::actingAs($context['reUser']);
        $this->postJson($path.'/'.$variationId.'/commands:re-scope', $reScopeCommand)
            ->assertStatus(202)->assertJsonPath('data.outcome', 'historical-result');
        Passport::actingAs($context['ownerUser']);
        $this->postJson($path.'/'.$variationId.'/commands:owner-value', $ownerValueCommand)
            ->assertStatus(202)->assertJsonPath('data.outcome', 'historical-result');
        $eventPayload = json_decode((string) DB::table('outbox_messages')->where('event_id', $decisionNotice->source_event_id)->value('payload'), true, 512, JSON_THROW_ON_ERROR);
        $eventPayload['payload']['transition'] = 'variation-order.owner-value.rejected';
        DB::table('outbox_messages')->where('event_id', $decisionNotice->source_event_id)->update([
            'payload' => json_encode($eventPayload, JSON_THROW_ON_ERROR),
        ]);
        $integrityInbox = app(ProjectNotifications::class)
            ->list($context['contractorUser'], $context['projectId']);
        self::assertNotContains($decisionNotice->id, array_column($integrityInbox['items'] ?? [], 'id'));
        DB::table('scoped_access_grants')->where('id', 'a9000000-0000-0000-0000-000000000020')->update([
            'status' => 'revoked', 'revoked_at' => now(),
        ]);
        $revokedInbox = app(ProjectNotifications::class)
            ->list($context['contractorUser'], $context['projectId']);
        self::assertContains($revokedInbox['status'], ['ready', 'inaccessible']);
        self::assertNotContains('payment-variation-order-decision-recorded', array_column($revokedInbox['items'] ?? [], 'code'));
        self::assertSame(1, DB::table('payment_ipc_claims')->count());
        self::assertSame(2, DB::table('payment_variation_order_versions')->count());
        self::assertSame(2, DB::table('payment_variation_order_decisions')->count());
        self::assertSame(4, DB::table('payment_variation_order_audits')->count());
        self::assertSame(4, DB::table('outbox_messages')->where('aggregate_type', 'payments.variation-order')->count());
    }

    /**
     * @param  null|array{description:string,responsibleCompanyId:string,status:'open'}  $conditionSnapshot
     * @return array{projectId:string,contractId:string,claimId:string,ownerCompanyId:string,consultantCompanyId:string,contractorCompanyId:string,contractorAccountId:string,qsAccountId:string,ownerAccountId:string,financeAccountId:string,contractorUser:User,qsUser:User,reUser:User,ownerUser:User,financeUser:User,grantId:string,ownerGrantId:string,financeGrantId:string}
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
        $ownerUser = User::factory()->create();
        $financeUser = User::factory()->create();

        foreach ([[$contractorCompanyId, 'Contractor'], [$ownerCompanyId, 'Client'], [$consultantCompanyId, 'Consultant']] as [$companyId, $type]) {
            Company::query()->create(['id' => $companyId, 'label' => 'Synthetic '.$type, 'company_types' => [$type], 'status' => 'active', 'record_version' => 1]);
        }
        CustomerAccount::query()->create(['id' => $contractorAccountId, 'company_id' => $contractorCompanyId, 'label' => 'Contractor submitter', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $qsAccountId, 'company_id' => $consultantCompanyId, 'label' => 'Appointed QS', 'status' => 'active', 'record_version' => 1]);
        $reAccountId = 'a5000000-0000-0000-0000-000000000004';
        CustomerAccount::query()->create(['id' => $reAccountId, 'company_id' => $consultantCompanyId, 'label' => 'Appointed Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $ownerPmAccountId, 'company_id' => $ownerCompanyId, 'label' => 'Owner project manager', 'status' => 'active', 'record_version' => 1]);
        $ownerAccountId = 'a5000000-0000-0000-0000-000000000005';
        $financeAccountId = 'a5000000-0000-0000-0000-000000000006';
        CustomerAccount::query()->create(['id' => $ownerAccountId, 'company_id' => $ownerCompanyId, 'label' => 'Owner CEO', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $financeAccountId, 'company_id' => $ownerCompanyId, 'label' => 'Owner Finance', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $contractorAccountId, 'user_id' => $contractorUser->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $qsAccountId, 'user_id' => $qsUser->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $reAccountId, 'user_id' => $reUser->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $ownerAccountId, 'user_id' => $ownerUser->id]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $financeAccountId, 'user_id' => $financeUser->id]);

        $this->seedCompanyOperationalSubscription($contractorCompanyId, $contractorAccountId);
        $this->seedCompanyOperationalSubscription($consultantCompanyId, $qsAccountId);
        $this->seedCompanyOperationalSubscription($ownerCompanyId, $ownerPmAccountId);

        DB::table('projects')->insert(['id' => $projectId, 'label' => 'Synthetic QS Project', 'owner_company_id' => $ownerCompanyId, 'creator_customer_user_id' => $qsUser->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => json_encode(['fixture:qs-certification:v1'], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->insert(['id' => $contractId, 'project_id' => $projectId, 'owner_company_id' => $ownerCompanyId, 'awarded_company_id' => $contractorCompanyId, 'tender_package_id' => 'a6000000-0000-0000-0000-000000000001', 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => 'a6000000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'terms_file_version_id' => 'a7000000-0000-0000-0000-000000000001', 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => $handoverId, 'businessVersion' => 1], JSON_THROW_ON_ERROR), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contract_work_items')->insert(['id' => 'ae000000-0000-0000-0000-000000000001', 'project_id' => $projectId, 'contract_id' => $contractId, 'contract_business_version' => 1, 'source_file_version_id' => 'a7000000-0000-0000-0000-000000000001', 'source_locator' => 'fixture:boq:structural-001', 'item_code' => 'STR-001', 'description' => 'Cast reinforced concrete to the approved foundation dimensions.', 'discipline' => 'Structural', 'unit' => 'm3', 'location' => 'Foundation', 'contracted_quantity' => '25.000000000', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contract_site_handover_revisions')->insert(['id' => $handoverRevisionId, 'handover_id' => $handoverId, 'contract_id' => $contractId, 'project_id' => $projectId, 'business_version' => 1, 'contract_business_version' => 1, 'inspection_date' => now()->toDateString(), 'effective_date' => now()->toDateString(), 'site_conditions' => 'Synthetic completed handover.', 'constraints' => 'None.', 'observations' => 'None.', 'designated_owner_project_manager_id' => $ownerPmAccountId, 'designated_contractor_site_manager_id' => $contractorAccountId, 'created_by_customer_account_id' => $ownerPmAccountId, 'attachment_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'command_id' => 'qs-handover-seed-001', 'command_fingerprint' => str_repeat('0', 64), 'created_at' => now()]);
        foreach ([
            ['b1000000-0000-0000-0000-000000000001', $contractorAccountId, $contractorCompanyId, 'contractor-site-manager'],
            ['b1000000-0000-0000-0000-000000000002', $qsAccountId, $consultantCompanyId, 'execution-resident-engineer'],
            ['b1000000-0000-0000-0000-000000000003', $ownerPmAccountId, $ownerCompanyId, 'owner-project-manager'],
        ] as [$signatureId, $actorAccountId, $companyId, $role]) {
            DB::table('contract_site_handover_signatures')->insert(['id' => $signatureId, 'handover_revision_id' => $handoverRevisionId, 'handover_business_version' => 1, 'actor_customer_account_id' => $actorAccountId, 'company_id' => $companyId, 'role_id' => $role, 'recorded_at' => now(), 'command_id' => 'qs-handover-signature-'.$role, 'command_fingerprint' => str_repeat('0', 64), 'created_at' => now(), 'updated_at' => now()]);
        }
        ScopedAccessGrant::query()->create(['id' => 'a9000000-0000-0000-0000-000000000011', 'customer_account_id' => $contractorAccountId, 'company_id' => $contractorCompanyId, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['contract.read'], 'context' => [], 'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $projectId, 'scope_tender_id' => null, 'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $ownerPmAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        DB::table('execution_appointments')->insert(['id' => 'a8000000-0000-0000-0000-000000000001', 'project_id' => $projectId, 'contract_id' => $contractId, 'company_id' => $consultantCompanyId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        $grantId = 'a9000000-0000-0000-0000-000000000001';
        ScopedAccessGrant::query()->create(['id' => $grantId, 'customer_account_id' => $qsAccountId, 'company_id' => $consultantCompanyId, 'role_id' => 'execution-quantity-surveyor', 'permission_ids' => ['payments.ipc.qs-certify'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $projectId, 'scope_tender_id' => null, 'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $qsAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        ScopedAccessGrant::query()->create(['id' => 'a9000000-0000-0000-0000-000000000004', 'customer_account_id' => $reAccountId, 'company_id' => $consultantCompanyId, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['payments.ipc.re-certify'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['qs-certified']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $projectId, 'scope_tender_id' => null, 'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $ownerPmAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        $ownerGrantId = 'a9000000-0000-0000-0000-000000000005';
        $financeGrantId = 'a9000000-0000-0000-0000-000000000006';
        foreach ([[$ownerGrantId, $ownerAccountId, 'owner-ceo'], [$financeGrantId, $financeAccountId, 'owner-finance']] as [$id, $accountId, $role]) {
            ScopedAccessGrant::query()->create(['id' => $id, 'customer_account_id' => $accountId, 'company_id' => $ownerCompanyId, 'role_id' => $role, 'permission_ids' => ['ipc.owner-approve'], 'context' => [], 'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['re-certified']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => $projectId, 'scope_tender_id' => null, 'scope_contract_id' => $contractId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $ownerPmAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        }
        DB::table('payment_ipc_claims')->insert(['id' => $claimId, 'project_id' => $projectId, 'contract_id' => $contractId, 'contract_business_version' => 1, 'contractor_company_id' => $contractorCompanyId, 'submitted_by_customer_account_id' => $contractorAccountId, 'state' => 'submitted', 'business_version' => 1, 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('payment_ipc_claim_lines')->insert(['id' => 'aa000000-0000-0000-0000-000000000001', 'claim_id' => $claimId, 'site_accepted_quantity_id' => 'ab000000-0000-0000-0000-000000000001', 'site_quantity_business_version' => 1, 'site_grade_decision_id' => 'ac000000-0000-0000-0000-000000000001', 'site_grade' => $conditionSnapshot === null ? 'A' : 'B', 'site_inspection_request_id' => 'ad000000-0000-0000-0000-000000000001', 'contract_work_item_id' => 'ae000000-0000-0000-0000-000000000001', 'contract_business_version' => 1, 'accepted_quantity' => '9.000000000', 'claimed_quantity' => '9.000000000', 'unit' => 'm3', 'condition_snapshot' => $conditionSnapshot === null ? null : json_encode($conditionSnapshot, JSON_THROW_ON_ERROR), 'evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'created_at' => now(), 'updated_at' => now()]);

        return compact('projectId', 'contractId', 'claimId', 'ownerCompanyId', 'consultantCompanyId', 'contractorCompanyId', 'contractorAccountId', 'qsAccountId', 'ownerAccountId', 'financeAccountId', 'contractorUser', 'qsUser', 'reUser', 'ownerUser', 'financeUser', 'grantId', 'ownerGrantId', 'financeGrantId');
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
    private function qsHistoryPath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/qs-history';
    }

    /** @param array{contractId:string} $context */
    private function reQueuePath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/re-queue';
    }

    /** @param array{contractId:string} $context */
    private function ownerQueuePath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/owner-queue';
    }

    /** @param array{contractId:string,reUser:User} $context */
    private function reHistoryPath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-re-certification-history';
    }

    /** @param array{contractId:string,claimId:string} $context */
    private function reCommandPath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:re-certify';
    }

    /** @param array{contractId:string,claimId:string} $context */
    private function reReturnPath(array $context): string
    {
        return '/api/v1/contracts/'.$context['contractId'].'/payment-ipc-claims/'.$context['claimId'].'/commands:return-to-qs';
    }

    /** @param array{contractId:string,claimId:string} $context */
    private function ownerCommandPath(array $context): string
    {
        return '/api/v1/ipc-versions/'.$context['claimId'].'/commands/owner-approve';
    }

    /** @param array{claimId:string} $context */
    private function ownerCommand(array $context, string $commandId, string $retryKey, int $businessVersion = 1, int $concurrencyVersion = 1): array
    {
        $target = ['recordType' => 'ipc-version', 'recordId' => $context['claimId'], 'businessVersion' => $businessVersion];

        return ['command' => [
            'commandId' => $commandId,
            'commandType' => 'ipc.owner-approve',
            'target' => $target,
            'expectedConcurrencyVersion' => $concurrencyVersion,
            'businessVersion' => $target,
            'evidenceFileVersionIds' => [],
            'retryKey' => $retryKey,
        ]];
    }

    /** @param array{contractId:string,claimId:string,qsUser:User,reUser:User} $context */
    private function certifyThroughResidentEngineer(array $context, bool $withLineDecision = false): void
    {
        Passport::actingAs($context['qsUser']);
        $body = [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '9.000000000',
        ];
        if ($withLineDecision) {
            $body['lineDecisions'] = [[
                'claimLineId' => 'aa000000-0000-0000-0000-000000000001',
                'certifiedQuantity' => '9.000000000',
                'measuredQuantity' => '9.500000000',
            ]];
        }
        $this->postJson($this->commandPath($context), $body, ['Idempotency-Key' => 'owner-test-qs-'.$context['claimId']])->assertCreated();

        Passport::actingAs($context['reUser']);
        $this->postJson($this->reCommandPath($context), [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
        ], ['Idempotency-Key' => 'owner-test-re-'.$context['claimId']])->assertCreated();
    }

    /** @param array{contractId:string,reUser:User} $context */
    private function grantContractRead(array $context, User $user): void
    {
        $accountId = (string) CustomerAccountLoginIdentity::query()->where('user_id', $user->id)->value('customer_account_id');
        $companyId = (string) CustomerAccount::query()->where('id', $accountId)->value('company_id');
        $projectId = (string) DB::table('contracts')->where('id', $context['contractId'])->value('project_id');

        ScopedAccessGrant::query()->create([
            'id' => 'a9000000-0000-0000-0000-000000000007',
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['contract.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => null,
            'scope_contract_id' => $context['contractId'],
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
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

    private function assertNoOwnerWrites(): void
    {
        self::assertSame(0, DB::table('payment_ipc_claim_owner_instructions')->count());
        self::assertSame(0, DB::table('payment_ipc_claim_owner_commands')->count());
        self::assertSame(0, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.owner-approve')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim-owner-instruction')->count());
    }
}

final class UnstatablePaymentEvidenceStream
{
    public $context;

    public static int $closeCount = 0;

    public function stream_open(string $path, string $mode, int $options): bool
    {
        return true;
    }

    public function stream_stat(): false
    {
        return false;
    }

    public function stream_close(): void
    {
        self::$closeCount++;
    }
}
