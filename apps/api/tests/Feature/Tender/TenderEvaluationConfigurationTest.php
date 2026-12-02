<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Services\TenderEvaluationConfigurationNoticeResolver;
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

    private const CONSULTANT = 'ad000000-0000-4000-8000-000000000009';

    private const CONSULTANT_ACCOUNT = 'ad000000-0000-4000-8000-000000000010';

    private const UNASSIGNED_CONSULTANT_ACCOUNT = 'ad000000-0000-4000-8000-000000000013';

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
        $payload['criteria'][0]['labelAr'] = 'القدرة الفنية';
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.version', 1)
            ->assertJsonPath('data.package_version', 2)
            ->assertJsonPath('data.expected_version', 0)
            ->assertJsonPath('data.amendment_allowed', true)
            ->assertJsonPath('data.criteria.0.category', 'technical')
            ->assertJsonPath('data.criteria.0.label_ar', 'القدرة الفنية');

        $this->assertDatabaseHas('tender_evaluation_configurations', [
            'tender_package_id' => self::TENDER, 'business_version' => 1, 'package_business_version' => 2,
        ]);
        $this->assertDatabaseCount('tender_evaluation_criteria', 2);
        $this->assertDatabaseHas('tender_evaluation_criteria', ['criterion_key' => 'technical-capacity', 'label_ar' => 'القدرة الفنية']);
        $this->assertDatabaseCount('tender_evaluation_committee_members', 1);
        $this->assertDatabaseHas('tender_evaluation_configurations', ['tender_package_id' => self::TENDER, 'amendment_allowed' => true]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.evaluation.configure', 'tender_package_id' => self::TENDER]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.evaluation-configuration']);
        $this->assertDatabaseHas('project_notifications', [
            'project_id' => self::PROJECT, 'recipient_customer_account_id' => self::MEMBER,
            'source_type' => TenderEvaluationConfigurationNoticeResolver::SOURCE_TYPE,
            'source_business_version' => 1,
        ]);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)->assertOk();
        $this->assertDatabaseCount('project_notifications', 1);
    }

    public function test_evaluation_assignment_notice_is_bound_to_current_committee_grant_and_configuration_version(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('evaluation-config-notice-current-authority'))
            ->assertCreated();
        $notice = DB::table('project_notifications')->where('recipient_customer_account_id', self::MEMBER)->first();
        self::assertNotNull($notice);
        self::assertSame('tender.evaluation.configuration-assigned', $notice->source_type);
        $resolver = app(TenderEvaluationConfigurationNoticeResolver::class);
        self::assertSame('tender-evaluation-committee-assigned', $resolver->resolve(self::PROJECT, $notice->source_record_id, (int) $notice->source_business_version, self::MEMBER)['code'] ?? null);
        self::assertTrue($resolver->canReadInbox(self::PROJECT, self::MEMBER));

        DB::table('scoped_access_grants')->where('customer_account_id', self::MEMBER)->update(['status' => 'revoked']);
        self::assertFalse($resolver->canReadInbox(self::PROJECT, self::MEMBER));
        self::assertNull($resolver->resolve(self::PROJECT, $notice->source_record_id, (int) $notice->source_business_version, self::MEMBER));
    }

    public function test_owner_procurement_workspace_reads_current_criteria_and_only_scoped_authority_candidates(): void
    {
        Company::query()->create(['id' => self::CONSULTANT, 'label' => 'Synthetic Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::CONSULTANT_ACCOUNT, 'company_id' => self::CONSULTANT, 'label' => 'Synthetic Consultant Evaluator', 'status' => 'active', 'record_version' => 1]);
        $this->grantForCompany(self::CONSULTANT_ACCOUNT, self::CONSULTANT, 'design-project-director', ['tender.evaluation.score']);
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('evaluation-config-read-workspace'))
            ->assertCreated();

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configuration')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER)
            ->assertJsonPath('data.package_version', 2)
            ->assertJsonPath('data.configuration.version', 1)
            ->assertJsonPath('data.configuration.criteria.0.label', 'Technical capacity')
            ->assertJsonPath('data.configuration.criteria.0.label_ar', null)
            ->assertJsonPath('data.committee_candidates.0.account_id', self::MEMBER)
            ->assertJsonFragment(['account_id' => self::CONSULTANT_ACCOUNT, 'label' => 'Synthetic Consultant Evaluator', 'role_reference' => 'design-project-director'])
            ->assertJsonPath('data.approval_candidates.0.account_id', self::PROCUREMENT)
            ->assertJsonMissingPath('data.bids')
            ->assertJsonMissingPath('data.financial_envelopes');
    }

    public function test_new_tender_uses_its_own_package_without_reusing_another_tenders_criteria(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('evaluation-config-prior-package'))
            ->assertCreated();
        $newTenderId = 'ad000000-0000-4000-8000-000000000014';
        DB::table('tender_packages')->insert([
            'id' => $newTenderId, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'package_number' => 'TND-SYNTHETIC-112', 'scope_kind' => 'full', 'section_refs' => '[]', 'state' => 'published',
            'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::PROCUREMENT,
            'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'synthetic-publish-112',
            'command_fingerprint' => hash('sha256', 'synthetic-publish-112'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->grant(self::PROCUREMENT, 'owner-procurement-manager', ['tender.evaluation.configure'], $newTenderId);

        $this->getJson('/api/v1/tenders/'.$newTenderId.'/evaluation-configuration')
            ->assertOk()
            ->assertJsonPath('data.tender_id', $newTenderId)
            ->assertJsonPath('data.package_version', 1)
            ->assertJsonPath('data.expected_version', 0)
            ->assertJsonPath('data.configuration', null)
            ->assertJsonMissingPath('data.financial_envelopes');
    }

    public function test_workspace_hides_revoked_candidates_but_preserves_immutable_configured_membership(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('evaluation-config-revoked-candidate'))
            ->assertCreated();
        DB::table('scoped_access_grants')->where('customer_account_id', self::MEMBER)->update(['status' => 'revoked']);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configuration')
            ->assertOk()
            ->assertJsonPath('data.configuration.committee_account_ids.0', self::MEMBER)
            ->assertJsonMissing(['account_id' => self::MEMBER])
            ->assertJsonPath('data.committee_candidates', []);
    }

    public function test_workspace_lists_only_issued_addendum_versions_for_criteria_amendment(): void
    {
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('evaluation-config-addendum-read'))
            ->assertCreated();
        $this->seedPublishedAddendumAndBidder();

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configuration')
            ->assertOk()
            ->assertJsonPath('data.published_addenda.0.number', 1)
            ->assertJsonPath('data.published_addenda.0.business_version', 1)
            ->assertJsonMissingPath('data.published_addenda.0.file_version_id');
    }

    public function test_owner_procurement_workspace_denies_cross_company_and_non_configurator_accounts(): void
    {
        $this->account('ad000000-0000-4000-8000-000000000008', 'Unprivileged Owner');
        Company::query()->create(['id' => 'ad000000-0000-4000-8000-000000000011', 'label' => 'Synthetic Other Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        $otherProcurement = User::factory()->create();
        CustomerAccount::query()->create(['id' => 'ad000000-0000-4000-8000-000000000012', 'company_id' => 'ad000000-0000-4000-8000-000000000011', 'label' => 'Other Owner Procurement', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => 'ad000000-0000-4000-8000-000000000012', 'user_id' => $otherProcurement->id]);
        $this->grantForCompany('ad000000-0000-4000-8000-000000000012', 'ad000000-0000-4000-8000-000000000011', 'owner-procurement-manager', ['tender.evaluation.configure']);
        Passport::actingAs(User::query()->whereKey(CustomerAccountLoginIdentity::query()->where('customer_account_id', 'ad000000-0000-4000-8000-000000000008')->value('user_id'))->firstOrFail());

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configuration')
            ->assertForbidden()
            ->assertJsonPath('error.code', 'FORBIDDEN');

        Passport::actingAs($otherProcurement);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configuration')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_NOT_FOUND');

        $this->getJson('/api/v1/tenders/'.(string) Str::uuid().'/evaluation-configuration')
            ->assertNotFound()
            ->assertJsonPath('error.code', 'TENDER_NOT_FOUND');
    }

    public function test_evaluation_configuration_denies_if_owner_login_identity_disappears_inside_transaction(): void
    {
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->procurement->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::PROCUREMENT)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $this->payload('identity-loss-evaluation-config'))
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping during evaluation configuration.');
        $this->assertDatabaseCount('tender_evaluation_configurations', 0);
        $this->assertDatabaseCount('tender_evaluation_criteria', 0);
        $this->assertDatabaseCount('tender_evaluation_committee_members', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_evaluation_criteria_amendment_denies_if_owner_login_identity_disappears_inside_transaction(): void
    {
        $initial = $this->payload('identity-loss-amendment-initial');
        $initial['amendmentAllowed'] = true;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $initial)->assertCreated();
        $this->seedPublishedAddendumAndBidder();
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();

        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->procurement->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::PROCUREMENT)->delete();
        });

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations/commands:amend', [
            'expected_configuration_version' => 1,
            'package_version' => 2,
            'addendum_number' => 1,
            'addendum_version' => 1,
            'criteria' => [
                ['criterion_id' => 'technical-capacity', 'category' => 'technical', 'label' => 'Amended capacity', 'weight' => 60, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
                ['criterion_id' => 'technical-safety', 'category' => 'technical', 'label' => 'Technical safety', 'weight' => 40, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
            ],
        ], ['Idempotency-Key' => 'identity-loss-criteria-amend-001'])
            ->assertForbidden()->assertJsonPath('error.code', 'FORBIDDEN');

        self::assertTrue($mappingRemoved, 'The test must remove the Owner login mapping during criteria amendment.');
        $this->assertDatabaseCount('tender_evaluation_configurations', 1);
        $this->assertDatabaseCount('tender_evaluation_criteria', 2);
        $this->assertDatabaseCount('tender_package_audits', $auditCount);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
    }

    public function test_rejects_invalid_weights_scales_or_duplicate_criteria_without_partial_records(): void
    {
        foreach ([
            fn (array $payload): array => array_replace_recursive($payload, ['criteria' => [['weight' => 101]]]),
            fn (array $payload): array => array_replace_recursive($payload, ['criteria' => [['maximumScore' => 0]]]),
            fn (array $payload): array => array_replace($payload, ['criteria' => [
                ['criterionId' => 'technical-capacity', 'category' => 'technical', 'label' => 'Technical capacity', 'weight' => 0, 'minimumScore' => 0, 'maximumScore' => 5, 'evidenceRequired' => true],
                ['criterionId' => 'technical-safety', 'category' => 'technical', 'label' => 'Technical safety', 'weight' => 0, 'minimumScore' => 0, 'maximumScore' => 5, 'evidenceRequired' => true],
            ]]),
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
        $payload = $this->payload('evaluation-config-review-workspace');
        $payload['criteria'][0]['labelAr'] = 'القدرة الفنية';
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)->assertCreated();
        Passport::actingAs(User::query()->whereKey(CustomerAccountLoginIdentity::query()->where('customer_account_id', self::MEMBER)->value('user_id'))->firstOrFail());
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/technical-review')
            ->assertOk()
            ->assertJsonPath('data.tender_id', self::TENDER)
            ->assertJsonPath('data.package_version', 2)
            ->assertJsonPath('data.configuration_version', 1)
            ->assertJsonPath('data.criteria.0.criterion_id', 'technical-capacity')
            ->assertJsonPath('data.criteria.0.label_ar', 'القدرة الفنية')
            ->assertJsonPath('data.bids', [])
            ->assertJsonMissingPath('data.financial_envelopes');
    }

    public function test_assigned_consultant_design_director_lists_only_current_committee_tenders(): void
    {
        Company::query()->create([
            'id' => self::CONSULTANT,
            'label' => 'Synthetic Consultant',
            'company_types' => ['Consultant'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        $consultantUser = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::CONSULTANT_ACCOUNT,
            'company_id' => self::CONSULTANT,
            'label' => 'Synthetic Consultant Evaluator',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CONSULTANT_ACCOUNT,
            'user_id' => $consultantUser->id,
        ]);
        $this->grantForCompany(self::CONSULTANT_ACCOUNT, self::CONSULTANT, 'design-project-director', ['tender.evaluation.score']);

        $unassignedConsultant = User::factory()->create();
        CustomerAccount::query()->create([
            'id' => self::UNASSIGNED_CONSULTANT_ACCOUNT,
            'company_id' => self::CONSULTANT,
            'label' => 'Synthetic Unassigned Consultant Evaluator',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::UNASSIGNED_CONSULTANT_ACCOUNT,
            'user_id' => $unassignedConsultant->id,
        ]);
        $this->grantForCompany(self::UNASSIGNED_CONSULTANT_ACCOUNT, self::CONSULTANT, 'design-project-director', ['tender.evaluation.score']);

        $payload = $this->payload('consultant-technical-review-list');
        $payload['committeeAccountIds'] = [self::MEMBER, self::CONSULTANT_ACCOUNT];
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)->assertCreated();

        $ownerEvaluator = CustomerAccountLoginIdentity::query()
            ->where('customer_account_id', self::MEMBER)
            ->value('user_id');
        Passport::actingAs(User::query()->findOrFail($ownerEvaluator));
        $this->getJson('/api/v1/tenders/my-technical-review-tenders')
            ->assertOk()
            ->assertJsonPath('data.0.tender_id', self::TENDER);

        Passport::actingAs($unassignedConsultant);
        $this->getJson('/api/v1/tenders/my-technical-review-tenders')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        Passport::actingAs($consultantUser);
        $this->getJson('/api/v1/tenders/my-technical-review-tenders')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.tender_id', self::TENDER)
            ->assertJsonMissingPath('data.0.project_id')
            ->assertJsonMissingPath('data.0.financial_envelope_id');

        ScopedAccessGrant::query()
            ->where('customer_account_id', self::CONSULTANT_ACCOUNT)
            ->update(['status' => 'revoked']);
        $this->getJson('/api/v1/tenders/my-technical-review-tenders')->assertForbidden();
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

    public function test_alternative_policy_is_versioned_with_the_committee_configuration(): void
    {
        $payload = $this->payload('evaluation-config-alternative-policy');
        $payload['alternativeMinimumAssessments'] = 1;
        $payload['alternativeDecisionAuthorityAccountId'] = self::MEMBER;

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.alternative_minimum_assessments', 1)
            ->assertJsonPath('data.alternative_decision_authority_account_id', self::MEMBER);

        $this->assertDatabaseHas('tender_evaluation_configurations', [
            'tender_package_id' => self::TENDER,
            'alternative_minimum_assessments' => 1,
            'alternative_decision_authority_account_id' => self::MEMBER,
        ]);
    }

    public function test_technical_pass_mark_is_optional_bounded_and_versioned_with_the_configuration(): void
    {
        $tooHigh = $this->payload('evaluation-config-pass-mark-high');
        $tooHigh['technicalPassMarkPercentage'] = 101;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $tooHigh)->assertUnprocessable();
        $this->assertDatabaseCount('tender_evaluation_configurations', 0);

        $payload = $this->payload('evaluation-config-pass-mark');
        $payload['technicalPassMarkPercentage'] = 60.5;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $payload)
            ->assertCreated()
            ->assertJsonPath('data.technical_pass_mark_percentage', 60.5);
        $this->assertDatabaseHas('tender_evaluation_configurations', ['tender_package_id' => self::TENDER, 'technical_pass_mark_percentage' => 60.5]);

        $this->getJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configuration')
            ->assertOk()
            ->assertJsonPath('data.configuration.technical_pass_mark_percentage', 60.5);
    }

    public function test_alternative_submission_is_disabled_by_default_without_bid_or_audit_side_effects(): void
    {
        Company::query()->create(['id' => self::BIDDER, 'label' => 'Synthetic Bidder', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $bidder = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::BIDDER_ACCOUNT, 'company_id' => self::BIDDER, 'label' => 'Synthetic Estimator', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::BIDDER_ACCOUNT, 'user_id' => $bidder->id]);
        $this->grantForCompany(self::BIDDER_ACCOUNT, self::BIDDER, 'contractor-estimator', ['tender.bid.submit']);
        Passport::actingAs($bidder);
        $bidId = (string) Str::uuid();

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/bids/'.$bidId.'/alternatives', [
            'title' => 'Synthetic technical option', 'rationale' => 'Regression fixture.',
            'expected_package_version' => 2, 'expected_bid_version' => 1,
        ], ['Idempotency-Key' => 'alternative-disabled-regression'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'ALTERNATIVES_DISABLED');

        $this->assertDatabaseCount('tender_alternatives', 0);
        $this->assertDatabaseCount('tender_alternative_events', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_enabled_criteria_amendment_requires_published_addendum_and_notifies_registered_bidders(): void
    {
        $initial = $this->payload('evaluation-config-amendable');
        $initial['amendmentAllowed'] = true;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $initial)
            ->assertCreated();
        $addendumId = $this->seedPublishedAddendumAndBidder();
        $criteria = [
            ['criterion_id' => 'technical-capacity', 'category' => 'technical', 'label' => 'Amended technical capacity', 'label_ar' => 'القدرة الفنية بعد التعديل', 'weight' => 60, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
            ['criterion_id' => 'technical-safety', 'category' => 'technical', 'label' => 'Technical safety', 'weight' => 40, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
        ];
        $amendmentCommand = [
            'expected_configuration_version' => 1, 'package_version' => 2, 'addendum_number' => 1, 'addendum_version' => 1,
            'criteria' => $criteria,
        ];
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations/commands:amend', $amendmentCommand, ['Idempotency-Key' => 'criteria-amend-enabled-001'])
            ->assertCreated()->assertJsonPath('data.version', 2)->assertJsonPath('data.criteria_addendum_id', $addendumId)
            ->assertJsonPath('data.criteria.0.label_ar', 'القدرة الفنية بعد التعديل');
        $auditCount = DB::table('tender_package_audits')->count();
        $outboxCount = DB::table('outbox_messages')->count();
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations/commands:amend', $amendmentCommand, ['Idempotency-Key' => 'criteria-amend-enabled-001'])
            ->assertOk()->assertJsonPath('data.version', 2);

        $this->assertDatabaseCount('tender_evaluation_configurations', 2);
        $this->assertDatabaseHas('tender_evaluation_configurations', ['tender_package_id' => self::TENDER, 'business_version' => 2, 'criteria_addendum_id' => $addendumId]);
        $this->assertDatabaseHas('tender_evaluation_criteria', ['configuration_id' => DB::table('tender_evaluation_configurations')->where('business_version', 2)->value('id'), 'label' => 'Amended technical capacity', 'label_ar' => 'القدرة الفنية بعد التعديل']);
        $this->assertDatabaseHas('tender_evaluation_criteria', ['configuration_id' => DB::table('tender_evaluation_configurations')->where('business_version', 1)->value('id'), 'label' => 'Technical capacity']);
        $amendmentEvent = DB::table('outbox_messages')->where('aggregate_type', 'tender.evaluation-configuration')->get()
            ->map(static fn (object $row): array => json_decode($row->payload, true, flags: JSON_THROW_ON_ERROR))
            ->first(static fn (array $event): bool => ($event['payload']['transition'] ?? null) === 'tender.evaluation.criteria-amend');
        self::assertNotNull($amendmentEvent);
        self::assertSame([self::BIDDER], $amendmentEvent['payload']['audienceCompanyIds']);
        $this->assertDatabaseCount('tender_package_audits', $auditCount);
        $this->assertDatabaseCount('outbox_messages', $outboxCount);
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

    public function test_zero_total_weight_amendment_is_rejected_without_mutating_configuration(): void
    {
        $initial = $this->payload('evaluation-config-zero-weight-amendment');
        $initial['amendmentAllowed'] = true;
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations', $initial)->assertCreated();
        $this->seedPublishedAddendumAndBidder();

        $this->postJson('/api/v1/tenders/'.self::TENDER.'/evaluation-configurations/commands:amend', [
            'expected_configuration_version' => 1, 'package_version' => 2, 'addendum_number' => 1, 'addendum_version' => 1,
            'criteria' => [
                ['criterion_id' => 'technical-capacity', 'category' => 'technical', 'label' => 'Capacity', 'weight' => 0, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
                ['criterion_id' => 'technical-safety', 'category' => 'technical', 'label' => 'Safety', 'weight' => 0, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true],
            ],
        ], ['Idempotency-Key' => 'zero-weight-criteria-amendment'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_EVALUATION_CONFIGURATION_INVALID');

        $this->assertDatabaseCount('tender_evaluation_configurations', 1);
        $this->assertDatabaseCount('tender_evaluation_criteria', 2);
        $this->assertDatabaseCount('tender_package_audits', 1);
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
    private function grant(string $accountId, string $roleId, array $permissions, ?string $tenderId = null): void
    {
        $this->grantForCompany($accountId, self::OWNER, $roleId, $permissions, $tenderId);
    }

    /** @param list<string> $permissions */
    private function grantForCompany(string $accountId, string $companyId, string $roleId, array $permissions, ?string $tenderId = null): void
    {
        ScopedAccessGrant::query()->create([
            'id' => (string) Str::uuid(), 'customer_account_id' => $accountId, 'company_id' => $companyId,
            'role_id' => $roleId, 'permission_ids' => $permissions, 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT,
            'scope_tender_id' => $tenderId ?? self::TENDER, 'scope_contract_id' => null,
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
