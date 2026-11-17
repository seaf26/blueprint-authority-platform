<?php

namespace Tests\Feature\Payments;

use App\Models\User;
use App\Modules\CompanySubscriptions\Http\Middleware\RequireCompanyMutationEntitlement;
use App\Modules\Contracts\DTOs\CompletedSiteHandoverSnapshot;
use App\Modules\Contracts\DTOs\ContractWorkItemSnapshot;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Contracts\Repositories\Eloquent\EloquentSiteContractSourceReader;
use App\Modules\Design\DTOs\ApprovedDesignRevisionSnapshot;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Site\Contracts\EloquentSiteAcceptedQuantityForPaymentReader;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class SiteGradeAcceptedQuantityIpcJourneyTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '58000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '58000000-0000-0000-0000-000000000002';

    private const CONSULTANT_COMPANY_ID = '58000000-0000-0000-0000-000000000003';

    private const PROJECT_ID = '78000000-0000-0000-0000-000000000001';

    private const CONTRACT_ID = '79000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_ACCOUNT_ID = '68000000-0000-0000-0000-000000000001';

    private const CONSULTANT_ACCOUNT_ID = '68000000-0000-0000-0000-000000000002';

    private const OWNER_ACCOUNT_ID = '68000000-0000-0000-0000-000000000003';

    private const HANDOVER_ID = '83000000-0000-0000-0000-000000000101';

    private const HANDOVER_REVISION_ID = '83000000-0000-0000-0000-000000000102';

    private const WORK_ITEM_ID = '85000000-0000-0000-0000-000000000101';

    private const DESIGN_DRAWING_ID = '87000000-0000-0000-0000-000000000101';

    private const DESIGN_REVISION_ID = '87000000-0000-0000-0000-000000000102';

    private const DESIGN_FILE_VERSION_ID = '88000000-0000-0000-0000-000000000101';

    private const SITE_DRAWING_ID = '86000000-0000-0000-0000-000000000101';

    private const SITE_DRAWING_FILE_VERSION_ID = '88000000-0000-0000-0000-000000000102';

    private const INSPECTION_A_ID = '81000000-0000-0000-0000-000000000101';

    private const INSPECTION_B_ID = '81000000-0000-0000-0000-000000000102';

    private const MISMATCHED_INSPECTION_ID = '81000000-0000-0000-0000-000000000103';

    private const MISMATCHED_DECISION_ID = '82000000-0000-0000-0000-000000000103';

    private const MISMATCHED_QUANTITY_ID = '84000000-0000-0000-0000-000000000103';

    private const PHOTO_A_FILE_VERSION_ID = '88000000-0000-0000-0000-000000000201';

    private const PHOTO_B_FILE_VERSION_ID = '88000000-0000-0000-0000-000000000202';

    private const APPOINTMENT_ID = '77000000-0000-0000-0000-000000000101';

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-11-04 10:30:00');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_persisted_grade_a_and_open_grade_b_sources_flow_through_the_real_reader_into_an_idempotent_ipc_claim(): void
    {
        // This regression begins with an available Site contract; company subscription setup is outside E-02.
        Storage::fake('local');
        $this->withoutMiddleware(RequireCompanyMutationEntitlement::class);
        $this->seedSourcesAndActors();
        $this->bindReadyHandoverFixture();

        $consultant = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'user_id' => $consultant->id,
        ]);
        Passport::actingAs($consultant);

        $accepted = [];
        foreach ([
            ['grade' => 'A', 'inspection' => self::INSPECTION_A_ID, 'photo' => self::PHOTO_A_FILE_VERSION_ID, 'quantity' => '10.250000000'],
            ['grade' => 'B', 'inspection' => self::INSPECTION_B_ID, 'photo' => self::PHOTO_B_FILE_VERSION_ID, 'quantity' => '8.500000000'],
        ] as $case) {
            $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$case['inspection'].'/commands:claim', [], [
                'Idempotency-Key' => $case['grade'] === 'A'
                    ? '89000000-0000-0000-0000-000000000101'
                    : '89000000-0000-0000-0000-000000000102',
            ])->assertCreated();

            $gradePayload = [
                'target' => ['recordType' => 'inspection-request', 'recordId' => $case['inspection'], 'businessVersion' => 2],
                'contractId' => self::CONTRACT_ID,
                'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => self::SITE_DRAWING_ID, 'businessVersion' => 2],
                'inspectionPhotoFileVersionIds' => [$case['photo']],
                'grade' => $case['grade'],
                'verifiedQuantity' => $case['quantity'],
            ];
            if ($case['grade'] === 'B') {
                $gradePayload['reason'] = 'Minor edge repair remains open';
            }

            $gradeResponse = $this->postJson('/api/v1/site/inspection-requests/'.$case['inspection'].'/grades', $gradePayload, [
                'Idempotency-Key' => 'e02-grade-'.strtolower($case['grade']).'-001',
                'If-Match' => '"2"',
            ])->assertCreated()
                ->assertJsonPath('data.grade', $case['grade'])
                ->assertJsonPath('data.outcome_state', $case['grade'] === 'B' ? 'accepted-with-conditions' : 'accepted')
                ->assertJsonPath('data.record_ref', [
                    'recordType' => 'inspection-request',
                    'recordId' => $case['inspection'],
                    'businessVersion' => 3,
                ])
                ->assertJsonPath('data.operative_decision_ref.recordType', 'inspection-grade')
                ->assertJsonPath('data.operative_decision_ref.businessVersion', 1)
                ->assertJsonPath('data.accepted_quantity_ref.recordType', 'accepted-quantity')
                ->assertJsonPath('data.accepted_quantity_ref.businessVersion', 1);

            if ($case['grade'] === 'B') {
                $gradeResponse->assertJsonPath('data.warnings', ['condition remains visible']);
            } else {
                $gradeResponse->assertJsonPath('data.warnings', []);
            }

            self::assertSame('accepted', DB::table('site_inspection_requests')->where('id', $case['inspection'])->value('state'));
            $accepted[$case['grade']] = [
                'inspectionId' => $case['inspection'],
                'decisionId' => $gradeResponse->json('data.operative_decision_ref.recordId'),
                'quantityId' => $gradeResponse->json('data.accepted_quantity_ref.recordId'),
                'acceptedQuantity' => $case['quantity'],
                'photoFileVersionId' => $case['photo'],
            ];
        }

        self::assertSame(2, DB::table('site_inspection_grade_ab_decisions')->count());
        self::assertSame(2, DB::table('site_accepted_quantities')->count());

        $reader = app(SiteAcceptedQuantityForPaymentReader::class);
        self::assertInstanceOf(EloquentSiteAcceptedQuantityForPaymentReader::class, $reader);
        $sources = [];
        foreach ($accepted as $grade => $facts) {
            $source = $reader->findAcceptedQuantity(self::CONTRACT_ID, $facts['quantityId'], 1);
            self::assertNotNull($source);
            self::assertSame(self::PROJECT_ID, $source->projectId);
            self::assertSame(1, $source->contractBusinessVersion);
            self::assertSame($facts['inspectionId'], $source->inspectionRequestId);
            self::assertSame(3, $source->inspectionBusinessVersion);
            self::assertSame($facts['decisionId'], $source->gradeDecisionId);
            self::assertSame(1, $source->gradeDecisionBusinessVersion);
            self::assertSame($grade, $source->grade);
            self::assertSame(self::WORK_ITEM_ID, $source->contractWorkItemId);
            self::assertSame($facts['acceptedQuantity'], $source->acceptedQuantity);
            self::assertSame('m3', $source->unit);
            self::assertSame([
                self::SITE_DRAWING_FILE_VERSION_ID,
                $facts['photoFileVersionId'],
            ], array_column($source->evidenceRefs, 'fileVersionId'));
            $sources[$grade] = $source;
        }

        $this->insertMismatchedAcceptedQuantitySource(
            $accepted['A']['inspectionId'],
            $accepted['A']['decisionId'],
            $accepted['A']['quantityId'],
        );
        self::assertNull($reader->findAcceptedQuantity(self::CONTRACT_ID, self::MISMATCHED_QUANTITY_ID, 1));
        self::assertNotNull($reader->findAcceptedQuantity(self::CONTRACT_ID, $accepted['A']['quantityId'], 1));

        self::assertNull($sources['A']->condition);
        self::assertSame([
            'description' => 'Minor edge repair remains open',
            'responsibleCompanyId' => self::CONTRACTOR_COMPANY_ID,
            'status' => 'open',
        ], $sources['B']->condition);

        $contractor = User::factory()->create();
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'user_id' => $contractor->id,
        ]);
        Passport::actingAs($contractor);

        $ipcOptions = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claim-options')
            ->assertOk()
            ->json('data.items');
        self::assertSame([
            $accepted['A']['quantityId'],
            $accepted['B']['quantityId'],
        ], array_column(array_column($ipcOptions, 'acceptedQuantityRef'), 'recordId'));
        self::assertNotContains(self::MISMATCHED_QUANTITY_ID, array_column(array_column($ipcOptions, 'acceptedQuantityRef'), 'recordId'));

        $claimBody = ['lines' => [
            [
                'acceptedQuantityId' => $accepted['A']['quantityId'],
                'acceptedQuantityBusinessVersion' => 1,
                'claimedQuantity' => '4.000000000',
            ],
            [
                'acceptedQuantityId' => $accepted['B']['quantityId'],
                'acceptedQuantityBusinessVersion' => 1,
                'claimedQuantity' => '3.500000000',
            ],
        ]];
        $claimHeaders = ['Idempotency-Key' => 'e02-ipc-claim-exact-001'];
        $draftResponse = $this->putJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claim-drafts/'.self::WORK_ITEM_ID, [
            'expectedVersion' => 0,
            'lines' => $claimBody['lines'],
        ], ['Idempotency-Key' => 'e02-ipc-draft-exact-001'])->assertCreated();
        $claimBody = ['draftId' => $draftResponse->json('data.draftId'), 'draftBusinessVersion' => 1, ...$claimBody];
        $claimResponse = $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims', $claimBody, $claimHeaders)
            ->assertCreated()
            ->assertJsonPath('data.state', 'submitted')
            ->assertJsonPath('data.outcome', 'committed');

        $expectedLines = [];
        foreach (['A', 'B'] as $grade) {
            $source = $sources[$grade];
            $expectedLines[] = [
                'acceptedQuantityRef' => [
                    'recordType' => 'accepted-quantity',
                    'recordId' => $source->id,
                    'businessVersion' => 1,
                ],
                'gradeDecisionRef' => [
                    'recordType' => 'inspection-grade',
                    'recordId' => $source->gradeDecisionId,
                    'businessVersion' => 1,
                ],
                'inspectionRef' => [
                    'recordType' => 'inspection-request',
                    'recordId' => $source->inspectionRequestId,
                    'businessVersion' => 3,
                ],
                'grade' => $grade,
                'acceptedQuantity' => $source->acceptedQuantity,
                'claimedQuantity' => $grade === 'A' ? '4.000000000' : '3.500000000',
                'unit' => 'm3',
                'conditions' => $source->condition === null ? [] : [$source->condition],
                'evidenceFileVersionIds' => array_column($source->evidenceRefs, 'fileVersionId'),
            ];
        }
        self::assertSame($expectedLines, $claimResponse->json('data.lines'));
        self::assertSame([
            [
                'description' => 'Minor edge repair remains open',
                'responsibleCompanyId' => self::CONTRACTOR_COMPANY_ID,
                'status' => 'open',
            ],
        ], $claimResponse->json('data.siteGradeConditions'));
        self::assertSame(['Minor edge repair remains open'], $claimResponse->json('data.siteWarnings'));
        self::assertArrayNotHasKey('amount', $claimResponse->json('data'));
        self::assertArrayNotHasKey('paymentStatus', $claimResponse->json('data'));

        $claimId = $claimResponse->json('data.reference.recordId');
        self::assertSame(1, $claimResponse->json('data.reference.businessVersion'));
        $claimRow = DB::table('payment_ipc_claims')->where('id', $claimId)->first();
        self::assertNotNull($claimRow);
        self::assertSame('2026-11-04 10:30:00', (string) $claimRow->submitted_at);
        self::assertSame(2, DB::table('payment_ipc_claim_lines')->where('claim_id', $claimId)->count());
        self::assertSame(1, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());

        $gradeBClaimLineId = (string) DB::table('payment_ipc_claim_lines')
            ->where('claim_id', $claimId)
            ->where('accepted_quantity_id', $accepted['B']['quantityId'])
            ->value('id');
        self::assertNotSame('', $gradeBClaimLineId);
        $gradeBClaimLineEvidenceRefs = json_decode(
            (string) DB::table('payment_ipc_claim_lines')->where('id', $gradeBClaimLineId)->value('evidence_refs'),
            true,
            512,
            JSON_THROW_ON_ERROR,
        );
        self::assertSame([
            self::SITE_DRAWING_FILE_VERSION_ID,
            self::PHOTO_B_FILE_VERSION_ID,
        ], array_column($gradeBClaimLineEvidenceRefs, 'fileVersionId'));

        $overClaim = ['lines' => [[
            'acceptedQuantityId' => $accepted['A']['quantityId'],
            'acceptedQuantityBusinessVersion' => 1,
            'claimedQuantity' => '6.250000001',
        ]]];
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims', ['draftId' => $claimBody['draftId'], 'draftBusinessVersion' => 2, ...$overClaim], [
            'Idempotency-Key' => 'e02-ipc-overclaim-a-001',
        ])->assertUnprocessable()->assertJsonPath('error.code', 'CLAIM_QUANTITY_EXCEEDED');
        self::assertSame(1, DB::table('payment_ipc_claims')->count());
        self::assertSame(2, DB::table('payment_ipc_claim_lines')->where('claim_id', $claimId)->count());
        self::assertSame(1, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(1, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());

        $remainingClaim = ['lines' => [[
            'acceptedQuantityId' => $accepted['A']['quantityId'],
            'acceptedQuantityBusinessVersion' => 1,
            'claimedQuantity' => '6.250000000',
        ]]];
        $remainingDraftResponse = $this->putJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claim-drafts/'.self::WORK_ITEM_ID, [
            'expectedVersion' => 2,
            'lines' => $remainingClaim['lines'],
        ], ['Idempotency-Key' => 'e02-ipc-draft-remaining-a-001'])->assertCreated();
        $remainingClaimBody = ['draftId' => $remainingDraftResponse->json('data.draftId'), 'draftBusinessVersion' => 3, ...$remainingClaim];
        $remainingClaimResponse = $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims', $remainingClaimBody, [
            'Idempotency-Key' => 'e02-ipc-remaining-a-001',
        ])->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.lines.0.acceptedQuantity', '10.250000000')
            ->assertJsonPath('data.lines.0.claimedQuantity', '6.250000000');
        $remainingClaimId = $remainingClaimResponse->json('data.reference.recordId');
        self::assertNotSame($claimId, $remainingClaimId);
        self::assertSame(2, DB::table('payment_ipc_claims')->count());
        self::assertSame(1, DB::table('payment_ipc_claim_lines')->where('claim_id', $remainingClaimId)->count());
        self::assertSame(2, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(2, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.submit')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());

        $overClaimAfterFullConsumption = ['lines' => [[
            'acceptedQuantityId' => $accepted['A']['quantityId'],
            'acceptedQuantityBusinessVersion' => 1,
            'claimedQuantity' => '0.000000001',
        ]]];
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims', ['draftId' => $remainingClaimBody['draftId'], 'draftBusinessVersion' => 4, ...$overClaimAfterFullConsumption], [
            'Idempotency-Key' => 'e02-ipc-overclaim-a-002',
        ])->assertUnprocessable()->assertJsonPath('error.code', 'CLAIM_QUANTITY_EXCEEDED');
        self::assertSame(2, DB::table('payment_ipc_claims')->count());
        self::assertSame(2, DB::table('payment_ipc_claim_lines')->where('claim_id', $claimId)->count());
        self::assertSame(1, DB::table('payment_ipc_claim_lines')->where('claim_id', $remainingClaimId)->count());
        self::assertSame(2, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(2, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.submit')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());

        $replay = $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims', $claimBody, $claimHeaders)
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');
        $expectedReplay = $claimResponse->json('data');
        $expectedReplay['outcome'] = 'historical-result';
        self::assertEquals($expectedReplay, $replay->json('data'));
        self::assertSame(2, DB::table('payment_ipc_claims')->count());
        self::assertSame(2, DB::table('payment_ipc_claim_lines')->where('claim_id', $claimId)->count());
        self::assertSame(2, DB::table('payment_ipc_claim_commands')->count());
        self::assertSame(2, DB::table('payment_ipc_audits')->where('action', 'payments.ipc.submit')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_type', 'payments.ipc-claim')->count());

        $qsUser = User::factory()->create();
        $qsAccountId = '68000000-0000-0000-0000-000000000004';
        CustomerAccount::query()->create([
            'id' => $qsAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic E-02 Quantity Surveyor',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $qsAccountId, 'user_id' => $qsUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '90000000-0000-0000-0000-000000000101',
            'customer_account_id' => $qsAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'execution-quantity-surveyor',
            'permission_ids' => ['payments.ipc.qs-certify'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $reUser = User::factory()->create();
        $reAccountId = '68000000-0000-0000-0000-000000000005';
        CustomerAccount::query()->create([
            'id' => $reAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic E-02 Resident Engineer',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $reAccountId, 'user_id' => $reUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '90000000-0000-0000-0000-000000000102',
            'customer_account_id' => $reAccountId,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['payments.ipc.re-certify'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['qs-certified']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        DB::table('contracts')->where('id', self::CONTRACT_ID)->update([
            'payment_quantity_dispute_contractor_action' => 'payments.ipc.quantity-dispute.submit',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '90000000-0000-0000-0000-000000000103',
            'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['payments.ipc.quantity-dispute.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        $claimConditions = [[
            'description' => 'Minor edge repair remains open',
            'responsibleCompanyId' => self::CONTRACTOR_COMPANY_ID,
            'status' => 'open',
        ]];
        Passport::actingAs($qsUser);
        $qsQueuePath = '/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims/qs-queue';
        $qsCommandPath = '/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims/'.$claimId.'/commands:qs-certify';
        $qsQueue = $this->getJson($qsQueuePath)->assertOk()->json('data');
        $queuedQsClaim = collect($qsQueue)->firstWhere('claimId', $claimId);
        self::assertNotNull($queuedQsClaim);
        self::assertSame($claimConditions, $queuedQsClaim['lines'][1]['conditions']);
        $qsEvidenceBytes = 'Synthetic QS measurement evidence pinned to Grade B.';
        $qsEvidenceResponse = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims/'.$claimId.'/lines/'.$gradeBClaimLineId.'/qs-evidence', [
            'file' => UploadedFile::fake()->createWithContent('ipc-qs-decision.pdf', $qsEvidenceBytes),
        ], ['Idempotency-Key' => 'e0200000-0000-4000-8000-000000000001'])->assertCreated();
        $qsEvidenceFileVersionId = (string) $qsEvidenceResponse->json('data.fileVersionId');
        $this->postJson($qsCommandPath, [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
            'qsQuantity' => '7.000000000',
            'reductionReason' => 'Site measurement supports a lower Grade B quantity.',
            'lineDecisions' => [
                [
                    'claimLineId' => (string) DB::table('payment_ipc_claim_lines')->where('claim_id', $claimId)->where('accepted_quantity_id', $accepted['A']['quantityId'])->value('id'),
                    'certifiedQuantity' => '4.000000000',
                ],
                [
                    'claimLineId' => $gradeBClaimLineId,
                    'certifiedQuantity' => '3.000000000',
                    'reductionReason' => 'Site measurement supports a lower Grade B quantity.',
                    'evidenceFileVersionIds' => [$qsEvidenceFileVersionId],
                ],
            ],
        ], ['Idempotency-Key' => 'e02-journey-qs-certify-001'])->assertCreated()
            ->assertJsonPath('data.state', 'qs-certified')
            ->assertJsonPath('data.certifiedQuantity', '7.000000000')
            ->assertJsonPath('data.lines.1.certifiedQuantity', '3.000000000')
            ->assertJsonPath('data.lines.1.reductionReason', 'Site measurement supports a lower Grade B quantity.')
            ->assertJsonPath('data.lines.1.evidenceFileVersionIds', [$qsEvidenceFileVersionId]);

        Passport::actingAs($reUser);
        $reQueuePath = '/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims/re-queue';
        $reCommandPath = '/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-claims/'.$claimId.'/commands:re-certify';
        $reQueue = $this->getJson($reQueuePath)->assertOk()->json('data');
        $queuedReClaim = collect($reQueue)->firstWhere('claimId', $claimId);
        self::assertNotNull($queuedReClaim);
        self::assertSame($claimConditions, $queuedReClaim['lines'][1]['conditions']);
        $this->postJson($reCommandPath, [
            'expectedBusinessVersion' => 1,
            'expectedConcurrencyVersion' => 1,
        ], ['Idempotency-Key' => 'e02-journey-re-certify-001'])->assertCreated()
            ->assertJsonPath('data.state', 're-certified');

        $gradeBPhotoFileVersionId = $sources['B']->evidenceRefs[1]['fileVersionId'];
        self::assertSame(self::PHOTO_B_FILE_VERSION_ID, $gradeBPhotoFileVersionId);
        self::assertSame(
            $gradeBPhotoFileVersionId,
            collect($claimResponse->json('data.lines'))->firstWhere('grade', 'B')['evidenceFileVersionIds'][1],
        );
        Passport::actingAs($contractor);
        $disputeEvidenceResponse = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/payment-ipc-quantity-disputes/contractor-options/'.$claimId.'/lines/'.$gradeBClaimLineId.'/evidence/contractor/'.$gradeBPhotoFileVersionId)
            ->assertOk()
            ->assertStreamed()
            ->assertHeader('Content-Type', 'application/octet-stream')
            ->assertHeader('Content-Length', (string) strlen($this->sourceEvidenceBytes($gradeBPhotoFileVersionId)))
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Cache-Control', 'max-age=0, no-store, private');
        self::assertSame($this->sourceEvidenceBytes($gradeBPhotoFileVersionId), $disputeEvidenceResponse->streamedContent());

        $disputeEvidenceAudits = DB::table('payment_ipc_audits')
            ->whereIn('action', [
                'payments.ipc.dispute-option-evidence.download.started',
                'payments.ipc.dispute-option-evidence.download.completed',
            ])
            ->orderBy('action')
            ->get();
        self::assertCount(2, $disputeEvidenceAudits);
        self::assertSame([
            'payments.ipc.dispute-option-evidence.download.completed',
            'payments.ipc.dispute-option-evidence.download.started',
        ], $disputeEvidenceAudits->pluck('action')->all());
        foreach ($disputeEvidenceAudits as $audit) {
            self::assertSame(self::CONTRACTOR_ACCOUNT_ID, $audit->actor_customer_account_id);
            self::assertSame(self::CONTRACTOR_COMPANY_ID, $audit->company_id);
            self::assertSame($claimId, $audit->record_id);
            self::assertSame($gradeBPhotoFileVersionId, json_decode((string) $audit->metadata, true, 512, JSON_THROW_ON_ERROR)['fileVersionId']);
        }
        $completedDisputeEvidenceAudit = $disputeEvidenceAudits->firstWhere('action', 'payments.ipc.dispute-option-evidence.download.completed');
        self::assertSame(strlen($this->sourceEvidenceBytes($gradeBPhotoFileVersionId)), json_decode((string) $completedDisputeEvidenceAudit->metadata, true, 512, JSON_THROW_ON_ERROR)['bytesSent']);
    }

    private function seedSourcesAndActors(): void
    {
        foreach ([
            [self::OWNER_COMPANY_ID, 'Client', 'Synthetic E-02 Owner'],
            [self::CONTRACTOR_COMPANY_ID, 'Contractor', 'Synthetic E-02 Contractor'],
            [self::CONSULTANT_COMPANY_ID, 'Consultant', 'Synthetic E-02 Consultant'],
        ] as [$id, $type, $label]) {
            Company::query()->create([
                'id' => $id,
                'label' => $label,
                'company_types' => [$type],
                'status' => 'active',
                'record_version' => 1,
            ]);
        }

        $creator = User::factory()->create();
        foreach ([
            [self::CONTRACTOR_ACCOUNT_ID, self::CONTRACTOR_COMPANY_ID, 'Synthetic E-02 Contractor Site Engineer'],
            [self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'Synthetic E-02 Resident Engineer'],
            [self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'Synthetic E-02 Owner Project Manager'],
        ] as [$id, $companyId, $label]) {
            CustomerAccount::query()->create([
                'id' => $id,
                'company_id' => $companyId,
                'label' => $label,
                'status' => 'active',
                'record_version' => 1,
            ]);
        }

        DB::table('projects')->insert([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic E-02 Project',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $creator->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'XXX',
            'settings_source_refs' => json_encode(['fixture:e-02-site-acceptance:v1'], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT_ID,
            'project_id' => self::PROJECT_ID,
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'awarded_company_id' => self::CONTRACTOR_COMPANY_ID,
            'tender_package_id' => '80000000-0000-0000-0000-000000000101',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode([
                'recordType' => 'tender.loa',
                'recordId' => '80000000-0000-0000-0000-000000000102',
                'businessVersion' => 1,
            ], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000002',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Available',
            'required_handover_ref' => json_encode([
                'recordType' => 'site-handover',
                'recordId' => self::HANDOVER_ID,
                'businessVersion' => 1,
            ], JSON_THROW_ON_ERROR),
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('contract_site_handover_revisions')->insert([
            'id' => self::HANDOVER_REVISION_ID,
            'handover_id' => self::HANDOVER_ID,
            'contract_id' => self::CONTRACT_ID,
            'project_id' => self::PROJECT_ID,
            'business_version' => 1,
            'contract_business_version' => 1,
            'inspection_date' => '2026-11-04',
            'effective_date' => '2026-11-04',
            'site_conditions' => 'Ready for this synthetic acceptance fixture.',
            'constraints' => 'None.',
            'observations' => 'Available Site source fixture.',
            'designated_owner_project_manager_id' => self::OWNER_ACCOUNT_ID,
            'designated_contractor_site_manager_id' => self::CONTRACTOR_ACCOUNT_ID,
            'created_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'attachment_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'command_id' => 'e02-handover-fixture-001',
            'command_fingerprint' => str_repeat('a', 64),
            'created_at' => now(),
        ]);
        DB::table('contract_work_items')->insert([
            'id' => self::WORK_ITEM_ID,
            'project_id' => self::PROJECT_ID,
            'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1,
            'source_file_version_id' => '79000000-0000-0000-0000-000000000002',
            'source_locator' => 'fixture:boq:structural-01',
            'item_code' => 'STR-01',
            'description' => 'Synthetic reinforced concrete work item',
            'discipline' => 'Structural',
            'unit' => 'm3',
            'contracted_quantity' => '100.000000000',
            'location' => 'Grid A1',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('execution_appointments')->insert([
            'id' => self::APPOINTMENT_ID,
            'project_id' => self::PROJECT_ID,
            'contract_id' => self::CONTRACT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'effective_from' => '2026-11-04 10:00:00',
            'effective_until' => '2026-11-04 11:00:00',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => '2026-11-04 10:00:00',
            'updated_at' => '2026-11-04 10:00:00',
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000101',
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'execution-site-engineer',
            'permission_ids' => ['contract.read', 'site.ir.claim', 'site.ir.grade-a', 'site.ir.grade-b'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['submitted', 'claimed']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-11-04 10:00:00',
            'effective_until' => '2026-11-04 11:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000102',
            'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-engineer',
            'permission_ids' => ['payments.ipc.submit'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => '2026-11-04 10:00:00',
            'effective_until' => '2026-11-04 11:00:00',
            'grantor_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        $siteDrawingEvidence = [
            'fileVersionId' => self::SITE_DRAWING_FILE_VERSION_ID,
            'fileId' => '88000000-0000-0000-0000-000000000112',
            'objectVersionId' => $this->sourceEvidenceObjectVersionId(self::SITE_DRAWING_FILE_VERSION_ID),
            'checksumSha256' => hash('sha256', $this->sourceEvidenceBytes(self::SITE_DRAWING_FILE_VERSION_ID)),
            'scope' => ['projectId' => self::PROJECT_ID, 'companyId' => self::CONTRACTOR_COMPANY_ID, 'contractId' => self::CONTRACT_ID],
            'owningBusinessVersion' => ['recordType' => 'shop-drawing', 'recordId' => self::SITE_DRAWING_ID, 'businessVersion' => 2],
        ];
        $this->seedFileVersion(
            'e02-site-drawing-file-meta', self::SITE_DRAWING_FILE_VERSION_ID, $siteDrawingEvidence['fileId'],
            'shop-drawing.pdf', 'application/pdf', self::CONTRACTOR_ACCOUNT_ID, self::CONTRACTOR_COMPANY_ID,
            'shop-drawing', self::SITE_DRAWING_ID, 2,
        );
        DB::table('site_contractor_drawings')->insert([
            'id' => self::SITE_DRAWING_ID,
            'project_id' => self::PROJECT_ID,
            'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1,
            'contractor_company_id' => self::CONTRACTOR_COMPANY_ID,
            'design_drawing_id' => self::DESIGN_DRAWING_ID,
            'design_revision_id' => self::DESIGN_REVISION_ID,
            'design_revision_business_version' => 2,
            'design_file_version_id' => self::DESIGN_FILE_VERSION_ID,
            'file_version_id' => self::SITE_DRAWING_FILE_VERSION_ID,
            'evidence_ref' => json_encode($siteDrawingEvidence, JSON_THROW_ON_ERROR),
            'discipline' => 'Structural',
            'drawing_number' => 'SD-E02',
            'title' => 'Synthetic field drawing',
            'status' => 'approved-for-field',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'reviewed_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'review_reason' => 'Synthetic fixture is approved for field use.',
            'submitted_at' => '2026-11-04 09:30:00',
            'reviewed_at' => '2026-11-04 09:35:00',
            'business_version' => 2,
            'record_version' => 2,
            'created_at' => '2026-11-04 09:30:00',
            'updated_at' => '2026-11-04 09:35:00',
        ]);

        foreach ([
            [self::INSPECTION_A_ID, 'Work inspection A'],
            [self::INSPECTION_B_ID, 'Work inspection B'],
        ] as [$inspectionId, $activity]) {
            DB::table('site_inspection_requests')->insert([
                'id' => $inspectionId,
                'project_id' => self::PROJECT_ID,
                'contract_id' => self::CONTRACT_ID,
                'contract_business_version' => 1,
                'handover_id' => self::HANDOVER_ID,
                'handover_revision_id' => self::HANDOVER_REVISION_ID,
                'handover_business_version' => 1,
                'contract_work_item_id' => self::WORK_ITEM_ID,
                'site_contractor_drawing_id' => self::SITE_DRAWING_ID,
                'drawing_business_version' => 2,
                'location_grid' => 'A1',
                'activity' => $activity,
                'discipline' => 'Structural',
                'inspection_type' => 'work-inspection',
                'state' => 'submitted',
                'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
                'submitted_at' => '2026-11-04 10:00:00',
                'due_at' => '2026-11-05 10:00:00',
                'business_version' => 1,
                'record_version' => 1,
                'created_at' => '2026-11-04 10:00:00',
                'updated_at' => '2026-11-04 10:00:00',
            ]);
        }

        $this->seedFileVersion(
            'e02-inspection-photo-meta-a', self::PHOTO_A_FILE_VERSION_ID, '88000000-0000-0000-0000-000000000211',
            'inspection-a.jpg', 'image/jpeg', self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID,
            'inspection-evidence', self::INSPECTION_A_ID, 2,
        );
        $this->seedFileVersion(
            'e02-inspection-photo-meta-b', self::PHOTO_B_FILE_VERSION_ID, '88000000-0000-0000-0000-000000000212',
            'inspection-b.jpg', 'image/jpeg', self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID,
            'inspection-evidence', self::INSPECTION_B_ID, 2,
        );
    }

    private function insertMismatchedAcceptedQuantitySource(string $inspectionId, string $decisionId, string $quantityId): void
    {
        $inspection = (array) DB::table('site_inspection_requests')->where('id', $inspectionId)->first();
        $inspection['id'] = self::MISMATCHED_INSPECTION_ID;
        $inspection['inspection_number'] = null;
        $inspection['drawing_business_version'] = 3;
        DB::table('site_inspection_requests')->insert($inspection);

        $decision = (array) DB::table('site_inspection_grade_ab_decisions')->where('id', $decisionId)->first();
        $decision['id'] = self::MISMATCHED_DECISION_ID;
        $decision['inspection_request_id'] = self::MISMATCHED_INSPECTION_ID;
        DB::table('site_inspection_grade_ab_decisions')->insert($decision);

        $quantity = (array) DB::table('site_accepted_quantities')->where('id', $quantityId)->first();
        $quantity['id'] = self::MISMATCHED_QUANTITY_ID;
        $quantity['inspection_request_id'] = self::MISMATCHED_INSPECTION_ID;
        $quantity['grade_ab_decision_id'] = self::MISMATCHED_DECISION_ID;
        DB::table('site_accepted_quantities')->insert($quantity);
    }

    private function seedFileVersion(
        string $id,
        string $fileVersionId,
        string $fileId,
        string $filename,
        string $mediaType,
        string $actorId,
        string $companyId,
        string $recordType,
        string $recordId,
        int $businessVersion,
    ): void {
        $objectVersionId = $this->sourceEvidenceObjectVersionId($fileVersionId);
        $bytes = $this->sourceEvidenceBytes($fileVersionId);
        $checksumSha256 = hash('sha256', $bytes);
        $objectPath = 'controlled-evidence/originals/'.$objectVersionId;
        Storage::disk('local')->put($objectPath, $bytes, ['visibility' => 'private']);
        self::assertTrue(Storage::disk('local')->setVisibility($objectPath, 'private'));

        DB::table('controlled_file_versions')->insert([
            'id' => $id,
            'file_version_id' => $fileVersionId,
            'file_id' => $fileId,
            'filename' => $filename,
            'media_type' => $mediaType,
            'uploader_actor_id' => $actorId,
            'uploader_company_id' => $companyId,
            'server_recorded_at' => '2026-11-04 09:45:00',
            'object_version_id' => $objectVersionId,
            'checksum_sha256' => $checksumSha256,
            'project_id' => self::PROJECT_ID,
            'scope_company_id' => $companyId,
            'scope_contract_id' => self::CONTRACT_ID,
            'scope_tender_id' => null,
            'owning_record_type' => $recordType,
            'owning_record_id' => $recordId,
            'owning_business_version' => $businessVersion,
            'lifecycle' => 'original',
            'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null,
            'correction' => null,
            'evidence_kind' => null,
            'expires_at' => null,
            'created_at' => '2026-11-04 09:45:00',
        ]);
    }

    private function sourceEvidenceObjectVersionId(string $fileVersionId): string
    {
        return 'e02-source-object-'.$fileVersionId;
    }

    private function sourceEvidenceBytes(string $fileVersionId): string
    {
        return 'Synthetic immutable E-02 source evidence for '.$fileVersionId.'.';
    }

    private function bindReadyHandoverFixture(): void
    {
        $design = new ApprovedDesignRevisionSnapshot(
            self::PROJECT_ID,
            self::DESIGN_DRAWING_ID,
            self::DESIGN_REVISION_ID,
            2,
            'Structural',
            self::DESIGN_FILE_VERSION_ID,
            ['fileVersionId' => self::DESIGN_FILE_VERSION_ID],
            null,
            self::OWNER_ACCOUNT_ID,
        );
        $this->app->instance(ApprovedDesignRevisionReader::class, new class($design) implements ApprovedDesignRevisionReader
        {
            public function __construct(private readonly ApprovedDesignRevisionSnapshot $design) {}

            public function findCurrentApproved(
                string $projectId,
                string $drawingId,
                string $revisionId,
                int $businessVersion,
                string $fileVersionId,
            ): ?ApprovedDesignRevisionSnapshot {
                return $projectId === $this->design->projectId
                    && $drawingId === $this->design->drawingId
                    && $revisionId === $this->design->revisionId
                    && $businessVersion === $this->design->businessVersion
                    && $fileVersionId === $this->design->fileVersionId
                    ? $this->design
                    : null;
            }

            public function findCurrentApprovedByRevision(
                string $projectId,
                string $revisionId,
                int $businessVersion,
            ): ?ApprovedDesignRevisionSnapshot {
                return $projectId === $this->design->projectId
                    && $revisionId === $this->design->revisionId
                    && $businessVersion === $this->design->businessVersion
                    ? $this->design
                    : null;
            }

            public function currentApprovedForProject(string $projectId): array
            {
                return $projectId === $this->design->projectId ? [$this->design] : [];
            }
        });

        $eloquent = app(EloquentSiteContractSourceReader::class);
        $this->app->instance(SiteContractSourceReader::class, new class($eloquent, self::CONTRACT_ID, self::HANDOVER_ID, self::HANDOVER_REVISION_ID) implements SiteContractSourceReader
        {
            public function __construct(
                private readonly EloquentSiteContractSourceReader $eloquent,
                private readonly string $contractId,
                private readonly string $handoverId,
                private readonly string $handoverRevisionId,
            ) {}

            public function contractForSite(string $contractId): ?SiteContractSnapshot
            {
                return $this->eloquent->contractForSite($contractId);
            }

            public function contractForSiteForUpdate(string $contractId): ?SiteContractSnapshot
            {
                return $this->eloquent->contractForSiteForUpdate($contractId);
            }

            public function activeSiteContractsForProject(string $projectId): array
            {
                return $this->eloquent->activeSiteContractsForProject($projectId);
            }

            public function workItemForSite(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot
            {
                return $this->eloquent->workItemForSite($contractId, $workItemId, $contractBusinessVersion);
            }

            public function workItemForSiteForUpdate(string $contractId, string $workItemId, int $contractBusinessVersion): ?ContractWorkItemSnapshot
            {
                return $this->eloquent->workItemForSiteForUpdate($contractId, $workItemId, $contractBusinessVersion);
            }

            public function workItemForSiteSourceLocator(string $contractId, string $sourceLocator, int $contractBusinessVersion): ?ContractWorkItemSnapshot
            {
                return $this->eloquent->workItemForSiteSourceLocator($contractId, $sourceLocator, $contractBusinessVersion);
            }

            public function workItemsForSite(string $contractId, int $contractBusinessVersion): array
            {
                return $this->eloquent->workItemsForSite($contractId, $contractBusinessVersion);
            }

            public function completedCurrentHandoverForSite(string $contractId, int $contractBusinessVersion): ?CompletedSiteHandoverSnapshot
            {
                if ($contractId !== $this->contractId || $contractBusinessVersion !== 1) {
                    return null;
                }

                return new CompletedSiteHandoverSnapshot($this->handoverId, $this->handoverRevisionId, 1, 1, []);
            }

            public function activeExecutionAppointmentId(string $companyId, string $projectId, string $contractId, Carbon $at): ?string
            {
                return $this->eloquent->activeExecutionAppointmentId($companyId, $projectId, $contractId, $at);
            }

            public function activeExecutionAppointmentCompanyIdsForSite(string $projectId, string $contractId, Carbon $at): array
            {
                return $this->eloquent->activeExecutionAppointmentCompanyIdsForSite($projectId, $contractId, $at);
            }
        });
    }
}
