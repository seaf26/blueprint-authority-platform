<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderAlternativeOptionsTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = 'ac000000-0000-4000-8000-000000000001';

    private const PROJECT = 'ac000000-0000-4000-8000-000000000002';

    private const TENDER = 'ac000000-0000-4000-8000-000000000003';

    private const PROCUREMENT = 'ac000000-0000-4000-8000-000000000004';

    private const MEMBER = 'ac000000-0000-4000-8000-000000000005';

    private const CONTRACTOR = 'ac000000-0000-4000-8000-000000000006';

    private const CONTRACTOR_ACCOUNT = 'ac000000-0000-4000-8000-000000000007';

    private const CONSULTANT = 'ac000000-0000-4000-8000-000000000008';

    private const CONSULTANT_ACCOUNT = 'ac000000-0000-4000-8000-000000000009';

    private const REGISTRATION = 'ac000000-0000-4000-8000-000000000010';

    private const BID = 'ac000000-0000-4000-8000-000000000011';

    private User $procurement;

    private User $member;

    private User $contractor;

    private User $consultant;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT, 'label' => 'Synthetic Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $this->procurement = $this->account(self::PROCUREMENT, self::OWNER, 'Synthetic Procurement');
        $this->member = $this->account(self::MEMBER, self::OWNER, 'Synthetic Committee Member');
        $this->contractor = $this->account(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR, 'Synthetic Estimator');
        $this->consultant = $this->account(self::CONSULTANT_ACCOUNT, self::CONSULTANT, 'Synthetic Design Director');

        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Alternative Project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $this->procurement->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-alternative-lifecycle:v1'],
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'package_number' => 'TND-ALTERNATIVE-SYNTHETIC', 'scope_kind' => 'full_project', 'section_refs' => '[]',
            'state' => 'published', 'business_version' => 2, 'record_version' => 2, 'alternatives_allowed' => true,
            'published_by_customer_account_id' => self::PROCUREMENT, 'publisher_role_reference' => 'owner-procurement-manager',
            'command_id' => 'alternative-lifecycle-publication', 'command_fingerprint' => hash('sha256', 'alternative-lifecycle-publication'),
            'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER,
            'initial_deadline' => now()->subDay(), 'resubmission_deadline' => now()->subHours(12), 'bid_deadline' => now()->addDay(),
            'opening_at' => now()->addDays(2), 'bid_bond_required' => false, 'bid_bond_requirement_text' => null,
            'required_evidence_kinds' => '[]', 'required_evidence_formats' => '{}', 'required_evidence_expiry' => '{}',
            'configured_by_customer_account_id' => self::PROCUREMENT, 'created_at' => now(),
        ]);

        $this->grant(self::PROCUREMENT, self::OWNER, 'owner-procurement-manager', ['tender.evaluation.configure', 'tender.award.approve']);
        $this->grant(self::MEMBER, self::OWNER, 'owner-technical-evaluator', ['tender.evaluation.score']);
        $this->grant(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR, 'contractor-estimator', ['tender.bid.submit', 'tender.documents.read']);
        $this->grant(self::CONSULTANT_ACCOUNT, self::CONSULTANT, 'design-project-director', ['tender.evaluation.score']);
        DB::table('design_appointments')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'consultant_company_id' => self::CONSULTANT,
            'source_agreement_ref' => 'synthetic:appointment:agreement', 'source_ref' => 'synthetic:appointment:design-director',
            'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'status' => 'active',
            'authorised_role_ids' => json_encode(['design-project-director'], JSON_THROW_ON_ERROR), 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);

        DB::table('tender_registrations')->insert([
            'id' => self::REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR, 'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'alternative-lifecycle-registration', 'command_fingerprint' => hash('sha256', 'alternative-lifecycle-registration'),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $attemptId = (string) Str::uuid();
        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId, 'tender_package_id' => self::TENDER, 'registration_id' => self::REGISTRATION,
            'company_id' => self::CONTRACTOR, 'attempt_number' => 1, 'status' => 'submitted', 'package_business_version' => 2,
            'registration_business_version' => 1, 'requirements_version_id' => null, 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'evidence_pins' => '[]', 'submitted_at' => now()->subHour(), 'command_id' => 'alternative-lifecycle-qualification',
            'command_fingerprint' => hash('sha256', 'alternative-lifecycle-qualification'), 'created_at' => now()->subHour(), 'updated_at' => now()->subHour(),
        ]);
        DB::table('tender_prequalification_decisions')->insert([
            'id' => (string) Str::uuid(), 'attempt_id' => $attemptId, 'criteria_id' => null, 'criteria_version' => null,
            'requirements_version_id' => null, 'decision' => 'Pass', 'score' => null, 'reason' => 'Synthetic qualification pass.',
            'evaluator_customer_account_id' => self::PROCUREMENT, 'evaluated_at' => now()->subMinutes(30),
            'command_id' => 'alternative-lifecycle-qualification-decision', 'command_fingerprint' => hash('sha256', 'alternative-lifecycle-qualification-decision'),
            'created_at' => now()->subMinutes(30), 'updated_at' => now()->subMinutes(30),
        ]);
        DB::table('tender_sealed_bids')->insert([
            'id' => self::BID, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR,
            'registration_id' => self::REGISTRATION, 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'package_business_version' => 2, 'business_version' => 1, 'record_version' => 1, 'server_received_at' => now()->subMinutes(10),
            'command_id' => 'alternative-lifecycle-base-bid', 'command_fingerprint' => hash('sha256', 'alternative-lifecycle-base-bid'),
            'created_at' => now()->subMinutes(10), 'updated_at' => now()->subMinutes(10),
        ]);
    }

    public function test_unstatable_alternative_evidence_returns_retryable_unavailable_without_bytes_or_delivery_audit(): void
    {
        Passport::actingAs($this->contractor);
        $alternativeId = $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives', [
            'title' => 'Synthetic alternative', 'rationale' => 'Synthetic technical evidence.',
            'expected_package_version' => 2, 'expected_bid_version' => 1,
        ], ['Idempotency-Key' => 'unstatable-alternative-create'])->assertCreated()->json('data.alternative_id');
        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/evidence', [
            'file' => UploadedFile::fake()->createWithContent('unstatable-alternative.pdf', 'private unstatable alternative evidence bytes'),
        ], ['Idempotency-Key' => 'unstatable-alternative-evidence'])->assertCreated();
        $fileVersionId = (string) DB::table('tender_alternative_evidence')->where('alternative_id', $alternativeId)->value('file_version_id');

        if (! in_array('unstatable-tender-alternative-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-tender-alternative-evidence', UnstatableTenderAlternativeEvidenceStream::class);
        }
        UnstatableTenderAlternativeEvidenceStream::$closeCount = 0;
        $this->app->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-tender-alternative-evidence://private', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });
        $auditCount = DB::table('controlled_file_download_audits')->count();
        $path = '/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/evidence/'.$fileVersionId.'/content';

        UnstatableTenderAlternativeEvidenceStream::$closeCount = 0;
        $this->call('HEAD', $path)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertDontSee('private unstatable Tender alternative evidence bytes', false)
            ->assertDontSee('unstatable-alternative.pdf', false)
            ->assertHeaderMissing('Content-Disposition')->assertHeaderMissing('Content-Length')->assertHeaderMissing('X-Content-Type-Options');

        self::assertSame(1, UnstatableTenderAlternativeEvidenceStream::$closeCount);
        self::assertSame($auditCount, DB::table('controlled_file_download_audits')->count());
        self::assertSame(0, DB::table('controlled_file_download_audits')->where('file_version_id', $fileVersionId)->where('event_type', 'started')->count());
        self::assertSame(0, DB::table('controlled_file_download_audits')->where('file_version_id', $fileVersionId)->where('event_type', 'completed')->count());

        UnstatableTenderAlternativeEvidenceStream::$closeCount = 0;
        $this->get($path)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SOURCE_UNAVAILABLE')
            ->assertJsonPath('error.message', 'Tender evidence is temporarily unavailable.')
            ->assertJsonPath('error.retryable', true)
            ->assertJsonStructure(['error' => ['code', 'message', 'retryable'], 'meta' => ['correlation_id', 'data_as_of']])
            ->assertDontSee('private unstatable Tender alternative evidence bytes', false)
            ->assertDontSee('unstatable-alternative.pdf', false)
            ->assertHeaderMissing('Content-Disposition')->assertHeaderMissing('Content-Length')->assertHeaderMissing('X-Content-Type-Options');

        self::assertSame(1, UnstatableTenderAlternativeEvidenceStream::$closeCount);
        self::assertSame($auditCount, DB::table('controlled_file_download_audits')->count());
    }

    public function test_enabled_alternative_stays_separate_and_moves_through_consultant_committee_and_authority_review(): void
    {
        Passport::actingAs($this->procurement);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', array_merge($this->evaluationPayload(), [
            'alternativeMinimumAssessments' => 1,
            'alternativeDecisionAuthorityAccountId' => self::MEMBER,
        ]), ['Idempotency-Key' => 'alternative-lifecycle-config'])
            ->assertCreated()->assertJsonPath('data.alternative_minimum_assessments', 1);

        Passport::actingAs($this->contractor);
        $created = $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives', [
            'title' => 'Low-carbon concrete mix', 'rationale' => 'Meets the issued performance requirements with reduced embodied carbon.',
            'expected_package_version' => 2, 'expected_bid_version' => 1,
        ], ['Idempotency-Key' => 'alternative-lifecycle-create'])->assertCreated();
        $alternativeId = $created->json('data.alternative_id');
        $created->assertJsonPath('data.status', 'draft')->assertJsonMissingPath('data.financial_envelope_id');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives', [
            'title' => 'Low-carbon concrete mix', 'rationale' => 'Meets the issued performance requirements with reduced embodied carbon.',
            'expected_package_version' => 2, 'expected_bid_version' => 1,
        ], ['Idempotency-Key' => 'alternative-lifecycle-create'])->assertOk()->assertJsonPath('data.alternative_id', $alternativeId);

        $this->post('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/evidence', [
            'file' => UploadedFile::fake()->create('technical-alternative.pdf', 40, 'application/pdf'),
        ], ['Idempotency-Key' => 'alternative-lifecycle-evidence'])->assertCreated();
        $fileVersionId = (string) DB::table('tender_alternative_evidence')->where('alternative_id', $alternativeId)->value('file_version_id');
        Passport::actingAs($this->consultant);
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/evidence/'.$fileVersionId.'/content')->assertNotFound();
        $this->assertDatabaseCount('controlled_file_download_audits', 0);
        Passport::actingAs($this->contractor);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/commands:submit', [
            'expected_alternative_version' => 1,
        ], ['Idempotency-Key' => 'alternative-lifecycle-submit'])->assertCreated()->assertJsonPath('data.status', 'submitted');

        $baseBidVersion = DB::table('tender_sealed_bids')->where('id', self::BID)->value('business_version');
        Passport::actingAs($this->member);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives')
            ->assertOk()->assertJsonPath('data.alternatives', []);

        Passport::actingAs($this->consultant);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives')
            ->assertOk()->assertJsonPath('data.alternatives.0.alternative_id', $alternativeId)
            ->assertJsonPath('data.alternatives.0.permissions.can_refer', true)
            ->assertJsonPath('data.alternatives.0.status', 'submitted')
            ->assertJsonMissingPath('data.alternatives.0.financial_envelope_id')
            ->assertJsonMissingPath('data.alternatives.0.ciphertext');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/committee-assessments', [
            'expected_alternative_version' => 2, 'decision' => 'compliant', 'reason' => 'A Director cannot record a committee assessment.',
        ], ['Idempotency-Key' => 'alternative-lifecycle-director-assessment'])->assertForbidden();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/commands:request-committee-review', [
            'expected_alternative_version' => 2, 'expected_configuration_version' => 1,
        ], ['Idempotency-Key' => 'alternative-lifecycle-refer'])->assertCreated()->assertJsonPath('data.status', 'review_requested');

        Passport::actingAs($this->member);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives')
            ->assertOk()->assertJsonPath('data.alternatives.0.alternative_id', $alternativeId)
            ->assertJsonPath('data.alternatives.0.permissions.can_refer', false)
            ->assertJsonPath('data.alternatives.0.permissions.can_assess', true)
            ->assertJsonPath('data.alternatives.0.permissions.can_decide', false);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/commands:decide', [
            'expected_alternative_version' => 3, 'expected_configuration_version' => 1,
            'decision' => 'admissible', 'reason' => 'This decision must wait for the configured committee assessment.',
        ], ['Idempotency-Key' => 'alternative-lifecycle-decision-before-assessment'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'ALTERNATIVE_REVIEW_NOT_READY');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/committee-assessments', [
            'expected_alternative_version' => 3, 'decision' => 'compliant', 'reason' => 'The submitted technical evidence meets the published requirements.',
        ], ['Idempotency-Key' => 'alternative-lifecycle-assessment'])->assertCreated()->assertJsonPath('data.business_version', 4);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives')
            ->assertOk()->assertJsonPath('data.alternatives.0.permissions.can_assess', false)
            ->assertJsonPath('data.alternatives.0.permissions.can_decide', true);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/commands:decide', [
            'expected_alternative_version' => 4, 'expected_configuration_version' => 1,
            'decision' => 'admissible', 'reason' => 'The required committee assessment is complete and the alternative conforms.',
        ], ['Idempotency-Key' => 'alternative-lifecycle-decision'])
            ->assertCreated()->assertJsonPath('data.status', 'decided')
            ->assertJsonPath('data.decision.eligible_for_future_recommendation', true)
            ->assertJsonMissingPath('data.amount_minor')->assertJsonMissingPath('data.financial_envelope_id');

        $this->assertDatabaseHas('tender_sealed_bids', ['id' => self::BID, 'business_version' => $baseBidVersion]);
        $this->assertDatabaseCount('tender_alternative_assessments', 1);
        $this->assertDatabaseCount('tender_alternative_decisions', 1);
        $this->assertDatabaseHas('tender_alternative_events', ['alternative_id' => $alternativeId, 'event_type' => 'decision-recorded']);
        $this->assertDatabaseHas('project_notifications', [
            'project_id' => self::PROJECT,
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'source_type' => 'tender.alternative.decision',
            'source_record_id' => $alternativeId,
            'source_business_version' => 5,
        ]);
        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.code', 'tender-alternative-decision-recorded')
            ->assertJsonPath('data.items.0.targetPath', '/dashboard/tenders/'.self::TENDER.'/documents')
            ->assertJsonMissingPath('data.items.0.reason')
            ->assertJsonMissingPath('data.items.0.alternativeId');
        $committeeGrantId = ScopedAccessGrant::query()->where('customer_account_id', self::MEMBER)
            ->where('role_id', 'owner-technical-evaluator')->value('id');
        self::assertIsString($committeeGrantId);
        ScopedAccessGrant::query()->whereKey($committeeGrantId)->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications')
            ->assertOk()->assertJsonPath('data.items', []);
        ScopedAccessGrant::query()->whereKey($committeeGrantId)->update(['status' => 'active', 'revoked_at' => null]);

        $successorConfigurationId = (string) Str::uuid();
        DB::table('tender_evaluation_configurations')->insert([
            'id' => $successorConfigurationId, 'tender_package_id' => self::TENDER, 'business_version' => 2,
            'package_business_version' => 2, 'amendment_allowed' => false, 'criteria_addendum_id' => null,
            'alternative_minimum_assessments' => 1, 'alternative_decision_authority_account_id' => self::MEMBER,
            'command_id' => 'alternative-lifecycle-config-successor', 'command_fingerprint' => hash('sha256', 'alternative-lifecycle-config-successor'),
            'configured_by_customer_account_id' => self::PROCUREMENT, 'configured_by_role_reference' => 'owner-procurement-manager', 'created_at' => now(),
        ]);
        DB::table('tender_evaluation_committee_members')->insert([
            'id' => (string) Str::uuid(), 'configuration_id' => $successorConfigurationId,
            'customer_account_id' => self::MEMBER, 'role_reference' => 'owner-technical-evaluator', 'created_at' => now(),
        ]);
        Passport::actingAs($this->contractor);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/notifications')
            ->assertOk()->assertJsonPath('data.items', []);
        Passport::actingAs($this->member);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives')
            ->assertOk()->assertJsonPath('data.alternatives', []);
        $this->get('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives/'.$alternativeId.'/evidence/'.$fileVersionId.'/content')->assertNotFound();
        $this->assertDatabaseCount('controlled_file_download_audits', 0);
        Passport::actingAs($this->consultant);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/bids/'.self::BID.'/alternatives')
            ->assertOk()->assertJsonPath('data.alternatives.0.alternative_id', $alternativeId)
            ->assertJsonPath('data.alternatives.0.permissions.can_refer', false);
    }

    /** @return array<string,mixed> */
    private function evaluationPayload(): array
    {
        return [
            'commandId' => 'alternative-lifecycle-config', 'expectedVersion' => 0, 'packageVersion' => 2, 'amendmentAllowed' => false,
            'criteria' => [
                ['criterionId' => 'technical-capacity', 'category' => 'technical', 'label' => 'Technical capacity', 'weight' => 60, 'minimumScore' => 0, 'maximumScore' => 5, 'evidenceRequired' => true],
                ['criterionId' => 'technical-safety', 'category' => 'technical', 'label' => 'Technical safety', 'weight' => 40, 'minimumScore' => 0, 'maximumScore' => 5, 'evidenceRequired' => true],
            ],
            'committeeAccountIds' => [self::MEMBER], 'approvalAccountIds' => [self::PROCUREMENT],
        ];
    }

    private function account(string $accountId, string $companyId, string $label): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        return $user;
    }

    /** @param list<string> $permissions */
    private function grant(string $accountId, string $companyId, string $roleId, array $permissions): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId,
            'role_id' => $roleId, 'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'grant_version' => 1, 'record_version' => 1,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addDays(3),
            'grantor_customer_account_id' => self::PROCUREMENT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}

final class UnstatableTenderAlternativeEvidenceStream
{
    public mixed $context;

    public static int $closeCount = 0;

    private int $position = 0;

    private string $bytes = 'private unstatable Tender alternative evidence bytes';

    public function stream_open(string $path, string $mode, int $options, ?string &$openedPath): bool
    {
        return true;
    }

    public function stream_read(int $count): string
    {
        $chunk = substr($this->bytes, $this->position, $count);
        $this->position += strlen($chunk);

        return $chunk;
    }

    public function stream_eof(): bool
    {
        return $this->position >= strlen($this->bytes);
    }

    public function stream_tell(): int
    {
        return $this->position;
    }

    public function stream_stat(): array|false
    {
        return false;
    }

    public function url_stat(string $path, int $flags): array|false
    {
        return false;
    }

    public function stream_close(): void
    {
        self::$closeCount++;
    }
}
