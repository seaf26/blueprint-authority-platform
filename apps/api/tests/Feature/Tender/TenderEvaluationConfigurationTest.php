<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class TenderEvaluationConfigurationTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = 'ad000000-0000-4000-8000-000000000001';

    private const PROJECT = 'ad000000-0000-4000-8000-000000000002';

    private const TENDER = 'ad000000-0000-4000-8000-000000000003';

    private const PROCUREMENT = 'ad000000-0000-4000-8000-000000000004';

    private const MEMBER = 'ad000000-0000-4000-8000-000000000005';

    private const BIDDER = 'ad000000-0000-4000-8000-000000000006';

    private const BIDDER_ACCOUNT = 'ad000000-0000-4000-8000-000000000007';

    private User $procurement;

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        $this->procurement = $this->account(self::PROCUREMENT, 'Synthetic Procurement');
        $this->account(self::MEMBER, 'Synthetic Evaluator');
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic Evaluation Project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $this->procurement->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-evaluation:v1'],
        ]);
        DB::table('tender_packages')->insert([
            'id' => self::TENDER, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'package_number' => 'TND-SYNTHETIC-111', 'scope_kind' => 'full', 'section_refs' => '[]', 'state' => 'published',
            'business_version' => 2, 'record_version' => 3, 'published_by_customer_account_id' => self::PROCUREMENT,
            'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'synthetic-publish-111',
            'command_fingerprint' => hash('sha256', 'synthetic-publish-111'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->grant(self::PROCUREMENT, 'owner-procurement-manager', ['tender.evaluation.configure', 'tender.award.approve']);
        $this->grant(self::MEMBER, 'owner-technical-evaluator', ['tender.evaluation.score']);
        Passport::actingAs($this->procurement);
    }

    public function test_publishes_versioned_criteria_and_authority_for_the_exact_package(): void
    {
        $payload = $this->payload('evaluation-config-v1');
        $payload['amendmentAllowed'] = true;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.version', 1)
            ->assertJsonPath('data.package_version', 2)
            ->assertJsonPath('data.amendment_allowed', true)
            ->assertJsonPath('data.criteria.0.category', 'technical');

        $this->assertDatabaseHas('tender_evaluation_configurations', [
            'tender_package_id' => self::TENDER, 'business_version' => 1, 'package_business_version' => 2,
        ]);
        $this->assertDatabaseCount('tender_evaluation_criteria', 2);
        $this->assertDatabaseCount('tender_evaluation_committee_members', 1);
        $this->assertDatabaseHas('tender_evaluation_configurations', ['tender_package_id' => self::TENDER, 'amendment_allowed' => true]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.evaluation.configure', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.evaluation-configuration']);
    }

    public function test_rejects_invalid_weights_scales_or_duplicate_criteria_without_partial_records(): void
    {
        foreach ([
            fn (array $payload): array => array_replace_recursive($payload, ['criteria' => [['weight' => 101]]]),
            fn (array $payload): array => array_replace_recursive($payload, ['criteria' => [['maximumScore' => 0]]]),
            function (array $payload): array {
                $payload['criteria'][1]['criterionId'] = $payload['criteria'][0]['criterionId'];

                return $payload;
            },
        ] as $index => $invalid) {
            $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $invalid($this->payload('invalid-evaluation-'.$index)))
                ->assertUnprocessable();
        }

        $this->assertDatabaseCount('tender_evaluation_configurations', 0);
        $this->assertDatabaseCount('tender_evaluation_criteria', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_rejects_financial_criteria_without_persisting_configuration(): void
    {
        $payload = $this->payload('evaluation-config-financial-rejected');
        $payload['criteria'][1]['category'] = 'financial';

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)
            ->assertUnprocessable();

        $this->assertDatabaseCount('tender_evaluation_configurations', 0);
        $this->assertDatabaseCount('tender_evaluation_criteria', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_rejects_financial_scores_without_persisting_configuration(): void
    {
        $payload = $this->payload('evaluation-config-financial-score-rejected');
        $payload['financialScores'] = ['financial-capacity' => 4.5];

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)
            ->assertUnprocessable();

        $this->assertDatabaseCount('tender_evaluation_configurations', 0);
        $this->assertDatabaseCount('tender_evaluation_criteria', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_assigned_committee_reads_a_technical_only_workspace_for_the_exact_package(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('evaluation-config-review-workspace'))->assertCreated();
        Passport::actingAs(User::query()->whereKey(CustomerAccountLoginIdentity::query()->where('customer_account_id', self::MEMBER)->value('user_id'))->firstOrFail());
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/technical-review')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER)
            ->assertJsonPath('data.package_version', 2)
            ->assertJsonPath('data.configuration_version', 1)
            ->assertJsonPath('data.criteria.0.criterion_id', 'technical-capacity')
            ->assertJsonPath('data.bids', [])
            ->assertJsonMissingPath('data.financial_envelopes');
    }

    public function test_amendment_disabled_configuration_rejects_criteria_change_without_new_versions(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('evaluation-config-disabled'))
            ->assertCreated();

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations/commands:amend', [
            'expected_configuration_version' => 1, 'package_version' => 2, 'addendum_number' => 1, 'addendum_version' => 1,
            'criteria' => [
                ['criterion_id' => 'technical-capacity', 'category' => 'technical', 'label' => 'Technical capacity revised', 'weight' => 60, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
                ['criterion_id' => 'technical-safety', 'category' => 'technical', 'label' => 'Technical safety', 'weight' => 40, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
            ],
        ], ['Idempotency-Key' => 'criteria-amend-disabled'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_CRITERIA_AMENDMENT_DISABLED');

        $this->assertDatabaseCount('tender_evaluation_configurations', 1);
        $this->assertDatabaseCount('tender_evaluation_criteria', 2);
        $this->assertDatabaseCount('tender_package_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    public function test_enabled_criteria_amendment_requires_published_addendum_and_notifies_registered_bidders(): void
    {
        $initial = $this->payload('evaluation-config-amendable');
        $initial['amendmentAllowed'] = true;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $initial)
            ->assertCreated();
        $addendumId = $this->seedPublishedAddendumAndBidder();
        $criteria = [
            ['criterion_id' => 'technical-capacity', 'category' => 'technical', 'label' => 'Amended technical capacity', 'weight' => 60, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
            ['criterion_id' => 'technical-safety', 'category' => 'technical', 'label' => 'Technical safety', 'weight' => 40, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
        ];
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations/commands:amend', [
            'expected_configuration_version' => 1, 'package_version' => 2, 'addendum_number' => 1, 'addendum_version' => 1,
            'criteria' => $criteria,
        ], ['Idempotency-Key' => 'criteria-amend-enabled-001'])
            ->assertCreated()->assertJsonPath('data.version', 2)->assertJsonPath('data.criteria_addendum_id', $addendumId);

        $this->assertDatabaseCount('tender_evaluation_configurations', 2);
        $this->assertDatabaseHas('tender_evaluation_configurations', ['tender_package_id' => self::TENDER, 'business_version' => 2, 'criteria_addendum_id' => $addendumId]);
        $this->assertDatabaseHas('tender_evaluation_criteria', ['configuration_id' => DB::table('tender_evaluation_configurations')->where('business_version', 2)->value('id'), 'label' => 'Amended technical capacity']);
        $this->assertDatabaseHas('tender_evaluation_criteria', ['configuration_id' => DB::table('tender_evaluation_configurations')->where('business_version', 1)->value('id'), 'label' => 'Technical capacity']);
        $amendmentEvent = DB::table('outbox_messages')->where('aggregate_type', 'tender.evaluation-configuration')->get()
            ->map(static fn (object $row): array => json_decode($row->payload, true, flags: JSON_THROW_ON_ERROR))
            ->first(static fn (array $event): bool => ($event['payload']['transition'] ?? null) === 'tender.evaluation.criteria-amend');
        self::assertNotNull($amendmentEvent);
        self::assertSame([self::BIDDER], $amendmentEvent['payload']['audienceCompanyIds']);
    }

    public function test_financial_criteria_amendment_is_rejected_without_mutating_configuration(): void
    {
        $initial = $this->payload('evaluation-config-financial-amendment');
        $initial['amendmentAllowed'] = true;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $initial)
            ->assertCreated();
        $this->seedPublishedAddendumAndBidder();

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations/commands:amend', [
            'expected_configuration_version' => 1, 'package_version' => 2, 'addendum_number' => 1, 'addendum_version' => 1,
            'criteria' => [
                ['criterion_id' => 'technical-capacity', 'category' => 'technical', 'label' => 'Amended technical capacity', 'weight' => 60, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
                ['criterion_id' => 'financial-capacity', 'category' => 'financial', 'label' => 'Financial capacity', 'weight' => 40, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
            ],
        ], ['Idempotency-Key' => 'financial-criteria-amend-rejected'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_EVALUATION_CONFIGURATION_INVALID');

        $this->assertDatabaseCount('tender_evaluation_configurations', 1);
        $this->assertDatabaseCount('tender_evaluation_criteria', 2);
        $this->assertDatabaseCount('tender_package_audits', 1);
        $this->assertDatabaseCount('outbox_messages', 1);
    }

    /** @return array<string,mixed> */
    private function payload(string $commandId): array
    {
        return [
            'commandId' => $commandId, 'expectedVersion' => 0, 'packageVersion' => 2,
            'amendmentAllowed' => false,
            'criteria' => [
                ['criterionId' => 'technical-capacity', 'category' => 'technical', 'label' => 'Technical capacity', 'weight' => 60, 'minimumScore' => 0, 'maximumScore' => 5, 'evidenceRequired' => true],
                ['criterionId' => 'technical-safety', 'category' => 'technical', 'label' => 'Technical safety', 'weight' => 40, 'minimumScore' => 0, 'maximumScore' => 5, 'evidenceRequired' => true],
            ],
            'committeeAccountIds' => [self::MEMBER], 'approvalAccountIds' => [self::PROCUREMENT],
        ];
    }

    private function account(string $accountId, string $label): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => self::OWNER, 'label' => $label, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);

        return $user;
    }

    /** @param list<string> $permissions */
    private function grant(string $accountId, string $roleId, array $permissions): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => self::OWNER,
            'role_id' => $roleId, 'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'tender', 'scope_company_id' => self::OWNER, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => self::TENDER, 'scope_contract_id' => null,
            'grant_version' => 1,
            'record_version' => 1,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addMonth(),
            'grantor_customer_account_id' => self::PROCUREMENT, 'status' => 'active', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function seedPublishedAddendumAndBidder(): string
    {
        Company::query()->create(['id' => self::BIDDER, 'label' => 'Synthetic Registered Bidder', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::BIDDER_ACCOUNT, 'company_id' => self::BIDDER, 'label' => 'Synthetic Bidder', 'status' => 'active', 'record_version' => 1]);
        DB::table('tender_registrations')->insert([
            'id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::BIDDER,
            'representative_customer_account_id' => self::BIDDER_ACCOUNT, 'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'criteria-amend-bidder-registration', 'command_fingerprint' => hash('sha256', 'criteria-amend-bidder-registration'),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $fileVersion = (string) Str::uuid();
        DB::table('controlled_file_versions')->insert([
            'id' => 'file:'.$fileVersion, 'file_version_id' => $fileVersion, 'file_id' => (string) Str::uuid(),
            'filename' => 'synthetic-source.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::PROCUREMENT,
            'uploader_company_id' => self::OWNER, 'server_recorded_at' => now(), 'object_version_id' => 'synthetic-criteria-amendment-object',
            'checksum_sha256' => hash('sha256', $fileVersion), 'project_id' => self::PROJECT, 'scope_company_id' => self::OWNER,
            'scope_contract_id' => null, 'scope_tender_id' => self::TENDER, 'owning_record_type' => 'tender.package',
            'owning_record_id' => self::TENDER, 'owning_business_version' => 2, 'lifecycle' => 'original', 'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null, 'correction' => null, 'evidence_kind' => null, 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now(),
        ]);
        $clarificationId = (string) Str::uuid();
        $responseId = (string) Str::uuid();
        $addendumId = (string) Str::uuid();
        DB::table('tender_clarifications')->insert([
            'id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'requester_company_id' => self::BIDDER,
            'requester_customer_account_id' => self::BIDDER_ACCOUNT, 'source_file_version_id' => $fileVersion,
            'question_text' => 'Synthetic criteria change.', 'status' => 'scope_change_pending', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'criteria-amend-source-question', 'command_fingerprint' => hash('sha256', 'criteria-amend-source-question'),
            'asked_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_clarification_responses')->insert([
            'id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1,
            'author_customer_account_id' => self::PROCUREMENT, 'author_role_reference' => 'owner-procurement-manager',
            'disposition' => 'scope_change_pending', 'answer_text' => 'Approved synthetic criteria addendum.', 'reason' => null,
            'command_id' => 'criteria-amend-source-response', 'command_fingerprint' => hash('sha256', 'criteria-amend-source-response'),
            'answered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('tender_addenda')->insert([
            'id' => $addendumId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'number' => 1,
            'business_version' => 1, 'source_clarification_id' => $clarificationId, 'source_response_id' => $responseId, 'source_response_version' => 1,
            'issued_by_customer_account_id' => self::PROCUREMENT, 'owner_company_id' => self::OWNER,
            'command_id' => 'criteria-amend-source-addendum', 'command_fingerprint' => hash('sha256', 'criteria-amend-source-addendum'),
            'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        return $addendumId;
    }
}
