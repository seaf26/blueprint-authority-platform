<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Access\TenderInvitationMail;
use Carbon\Carbon;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Passport;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;

final class TenderPackagePublicationTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER_COMPANY_ID = '55000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '55000000-0000-0000-0000-000000000002';

    private const PUBLISHER_ACCOUNT_ID = '65000000-0000-0000-0000-000000000001';

    private const PROJECT_ID = '75000000-0000-4000-8000-000000000001';

    private const WORK_FIELD_ID = '76000000-0000-0000-0000-000000000001';

    private const FROZEN_AT = '2026-10-26 09:00:00';

    private string $passportTestKeyPath;

    private User $publisher;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(self::FROZEN_AT);

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-tender-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $this->publisher = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::PUBLISHER_ACCOUNT_ID, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Procurement Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::PUBLISHER_ACCOUNT_ID, 'user_id' => $this->publisher->id]);
        Project::query()->create(['id' => self::PROJECT_ID, 'label' => 'Synthetic Tender Project', 'owner_company_id' => self::OWNER_COMPANY_ID, 'creator_customer_user_id' => $this->publisher->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:project:v1']]);
        DB::table('tender_work_fields')->insert([
            'id' => self::WORK_FIELD_ID,
            'code' => 'synthetic-building-field',
            'label' => 'Synthetic building field',
            'active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->grantPublisher();
        $this->freezeAllDisciplines();
        Passport::actingAs($this->publisher);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);
        parent::tearDown();
    }

    public function test_authorized_owner_can_publish_a_complete_version_pinned_tender_package(): void
    {
        $this->getJson('/api/v1/tender-work-fields')
            ->assertOk()
            ->assertJsonPath('data.0.id', self::WORK_FIELD_ID)
            ->assertJsonPath('data.0.label', 'Synthetic building field');
        $response = $this->publish('tender-publish-101')->assertCreated()
            ->assertJsonPath('data.outcome', 'committed')
            ->assertJsonPath('data.record.recordType', 'tender.package');
        $packageId = $response->json('data.record.recordId');
        $this->assertDatabaseHas('tender_packages', ['id' => $packageId, 'project_id' => self::PROJECT_ID, 'work_field_id' => self::WORK_FIELD_ID, 'state' => 'published', 'business_version' => 1]);
        $this->assertDatabaseHas('tender_prequalification_configurations', [
            'tender_package_id' => $packageId,
            'initial_deadline' => '2026-10-27 06:00:00',
            'resubmission_deadline' => '2026-10-28 06:00:00',
            'bid_deadline' => '2026-10-29 06:00:00',
            'opening_at' => '2026-10-30 06:00:00',
            'bid_bond_required' => 1,
            'bid_bond_requirement_text' => 'Provide a valid bid bond for this package.',
            'configured_by_customer_account_id' => self::PUBLISHER_ACCOUNT_ID,
        ]);
        $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $packageId)->first();
        $expectedEvidenceFormats = [
            'companyRegistration' => ['application/pdf'],
            'projectHistory' => ['application/pdf'],
            'employeeCount' => ['application/pdf'],
            'equipment' => ['application/pdf'],
            'financialStatements' => ['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
            'solvencyLetter' => ['application/pdf'],
            'bidBond' => ['application/pdf'],
        ];
        $actualEvidenceFormats = json_decode($configuration->required_evidence_formats, true, 512, JSON_THROW_ON_ERROR);
        $actualExpiryRequirements = json_decode($configuration->required_evidence_expiry, true, 512, JSON_THROW_ON_ERROR);
        $expectedExpiryRequirements = [
            'companyRegistration' => true,
            'projectHistory' => false,
            'employeeCount' => false,
            'equipment' => false,
            'financialStatements' => false,
            'solvencyLetter' => false,
            'bidBond' => true,
        ];
        ksort($expectedEvidenceFormats);
        ksort($actualEvidenceFormats);
        ksort($expectedExpiryRequirements);
        ksort($actualExpiryRequirements);
        self::assertSame($expectedEvidenceFormats, $actualEvidenceFormats);
        self::assertSame($expectedExpiryRequirements, $actualExpiryRequirements);
        self::assertSame([
            'companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter', 'bidBond',
        ], json_decode($configuration->required_evidence_kinds, true, 512, JSON_THROW_ON_ERROR));
        $this->assertDatabaseCount('tender_package_design_freezes', 5);
        $this->assertDatabaseCount('tender_package_file_versions', 8);
        $this->assertSame([
            '88000000-0000-0000-0000-000000000001',
            '88000000-0000-0000-0000-000000000002',
            '88000000-0000-0000-0000-000000000003',
            '88000000-0000-0000-0000-000000000004',
            '88000000-0000-0000-0000-000000000005',
            '88000000-0000-0000-0000-000000000010',
            '88000000-0000-0000-0000-000000000011',
            '88000000-0000-0000-0000-000000000012',
        ], DB::table('tender_package_file_versions')->where('tender_package_id', $packageId)->orderBy('file_version_id')->pluck('file_version_id')->all());
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.publish', 'tender_package_id' => $packageId]);
        $this->assertDatabaseHas('outbox_messages', ['aggregate_type' => 'tender.package', 'aggregate_id' => $packageId]);
    }

    public function test_publication_pins_the_exact_current_penalty_rules_document_when_selected(): void
    {
        $fileVersionId = '88000000-0000-0000-0000-000000000013';
        $documentId = '89000000-0000-0000-0000-000000000013';
        $this->projectDocument($fileVersionId, $documentId, 'penaltyRules', 'Synthetic penalty rules');
        $payload = $this->payload();
        $payload['penalty_rules_file_version_id'] = $fileVersionId;

        $response = $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'tender-publish-penalty-rules'])
            ->assertCreated();
        $packageId = $response->json('data.record.recordId');

        $this->assertDatabaseHas('tender_package_file_versions', [
            'tender_package_id' => $packageId,
            'file_version_id' => $fileVersionId,
            'kind' => 'penaltyRules',
            'source_ref->recordType' => 'project-document',
            'source_ref->recordId' => $documentId,
            'source_ref->businessVersion' => 1,
        ]);

        $wrongKindId = '88000000-0000-0000-0000-000000000014';
        $this->projectDocument($wrongKindId, '89000000-0000-0000-0000-000000000014', 'conditions', 'Wrong-kind document');
        $wrongKindPayload = $this->payload();
        $wrongKindPayload['penalty_rules_file_version_id'] = $wrongKindId;
        $this->postJson($this->url(), $wrongKindPayload, ['Idempotency-Key' => 'tender-publish-wrong-penalty-kind'])
            ->assertUnprocessable()
            ->assertJsonPath('error.blockers.0.type', 'project-document-version-not-current');
        $this->assertDatabaseCount('tender_packages', 1);
    }

    public function test_section_package_accepts_one_section_reference_and_rejects_multiple(): void
    {
        $singleSection = $this->payload();
        $singleSection['scope'] = ['kind' => 'sections', 'section_refs' => ['02']];
        $this->postJson($this->url(), $singleSection, ['Idempotency-Key' => 'tender-section-single'])
            ->assertCreated();
        $record = DB::table('tender_packages')->where('scope_kind', 'sections')->first();
        self::assertNotNull($record);
        self::assertSame(['02'], json_decode((string) $record->section_refs, true, 512, JSON_THROW_ON_ERROR));
        $sectionPackageId = (string) $record->id;
        $this->assertDatabaseHas('tender_package_file_versions', [
            'tender_package_id' => $sectionPackageId,
            'file_version_id' => $singleSection['boq_file_version_id'],
            'kind' => 'boq',
        ]);

        $multipleSections = $this->payload();
        $multipleSections['scope'] = ['kind' => 'sections', 'section_refs' => ['02', '03']];
        $this->postJson($this->url(), $multipleSections, ['Idempotency-Key' => 'tender-section-multiple'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'INVALID_REQUEST');
        $blankSection = $this->payload();
        $blankSection['scope'] = ['kind' => 'sections', 'section_refs' => ['   ']];
        $this->postJson($this->url(), $blankSection, ['Idempotency-Key' => 'tender-section-blank'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('tender_packages', 1);
    }

    public function test_publication_requires_the_boq_file_version_field_even_when_null_is_used_for_a_blocker(): void
    {
        $payload = $this->payload();
        unset($payload['boq_file_version_id']);

        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'missing-boq-version-101'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['boq_file_version_id']);

        self::assertDatabaseCount('tender_packages', 0);
        self::assertDatabaseCount('tender_package_file_versions', 0);
        self::assertDatabaseCount('tender_package_design_freezes', 0);
        self::assertDatabaseCount('tender_package_penalty_texts', 0);
        self::assertDatabaseCount('tender_package_commands', 0);
        self::assertDatabaseCount('tender_package_audits', 0);
    }

    public function test_package_publication_rejects_boq_line_partition_fields(): void
    {
        $payload = $this->payload();
        $payload['boq_line_ids'] = ['BOQ-001'];

        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'tender-no-boq-lines'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'INVALID_REQUEST');

        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
    }

    public function test_each_missing_or_stale_design_freeze_blocks_without_any_issued_effect(): void
    {
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $discipline) {
            DB::table('design_project_disciplines')->where('project_id', self::PROJECT_ID)->where('discipline', $discipline)->update(['state' => 'draft']);
            $this->publish('missing-'.$discipline)->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_GUARD_FAILED')->assertJsonPath('error.blockers.0.discipline', $discipline);
            DB::table('design_project_disciplines')->where('project_id', self::PROJECT_ID)->where('discipline', $discipline)->update(['state' => 'frozen']);
        }
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $discipline) {
            DB::table('design_project_disciplines')->where('project_id', self::PROJECT_ID)->where('discipline', $discipline)->update(['business_revision' => 3]);
            $this->publish('stale-'.$discipline)->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_GUARD_FAILED')->assertJsonPath('error.blockers.0.discipline', $discipline);
            DB::table('design_project_disciplines')->where('project_id', self::PROJECT_ID)->where('discipline', $discipline)->update(['business_revision' => 2]);
        }
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_section_tender_still_requires_every_design_freeze_to_be_current(): void
    {
        DB::table('design_project_disciplines')
            ->where('project_id', self::PROJECT_ID)
            ->where('discipline', 'architectural')
            ->update(['business_revision' => 3]);

        $payload = $this->payload();
        $payload['scope'] = ['kind' => 'sections', 'section_refs' => ['02']];

        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'section-tender-stale-design-freeze-001'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_GUARD_FAILED')
            ->assertJsonPath('error.blockers.0.type', 'design-freeze-not-current')
            ->assertJsonPath('error.blockers.0.discipline', 'architectural');

        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_file_versions', 0);
        $this->assertDatabaseCount('tender_package_design_freezes', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_missing_package_fields_block_without_number_version_audit_or_outbox(): void
    {
        $payload = $this->payload();
        $payload['boq_file_version_id'] = null;
        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'missing-boq'])->assertUnprocessable()->assertJsonPath('error.code', 'TENDER_GUARD_FAILED');
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_inactive_platform_work_field_blocks_publication_without_issuing_any_records(): void
    {
        DB::table('tender_work_fields')->where('id', self::WORK_FIELD_ID)->update(['active' => false]);
        $this->publish('inactive-work-field')->assertUnprocessable()
            ->assertJsonPath('error.blockers.0.type', 'work-field-unavailable');
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_tender_publication_rejects_a_project_document_version_that_is_no_longer_current(): void
    {
        DB::table('project_documents')->where('document_kind', 'boq')->update(['current_version' => 2]);

        $this->publish('stale-project-source')->assertUnprocessable()
            ->assertJsonPath('error.blockers.0.type', 'project-document-version-not-current');
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_file_versions', 0);
    }

    public function test_duplicate_file_version_across_proposed_package_roles_blocks_without_issuing_any_records(): void
    {
        $payload = $this->payload();
        $payload['condition_file_version_ids'] = [$payload['boq_file_version_id']];

        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'duplicate-package-source-101'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_GUARD_FAILED')
            ->assertJsonPath('error.blockers.0.type', 'file-version-duplicated')
            ->assertJsonPath('error.blockers.0.fileVersionId', $payload['boq_file_version_id']);

        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_file_versions', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_duplicate_file_versions_between_source_roles_and_design_drawings_block_without_side_effects(): void
    {
        $conditionAndSpecificationDuplicate = $this->payload();
        $conditionAndSpecificationDuplicate['specification_file_version_ids'] = $conditionAndSpecificationDuplicate['condition_file_version_ids'];

        $duplicateWithinConditions = $this->payload();
        $duplicateWithinConditions['condition_file_version_ids'][] = $duplicateWithinConditions['condition_file_version_ids'][0];

        $boqAndDrawingDuplicate = $this->payload();
        $boqAndDrawingDuplicate['boq_file_version_id'] = '88000000-0000-0000-0000-000000000001';

        $conditionAndDrawingDuplicate = $this->payload();
        $conditionAndDrawingDuplicate['condition_file_version_ids'] = ['88000000-0000-0000-0000-000000000001'];

        $specificationAndDrawingDuplicate = $this->payload();
        $specificationAndDrawingDuplicate['specification_file_version_ids'] = ['88000000-0000-0000-0000-000000000001'];

        $duplicateWithinSpecifications = $this->payload();
        $duplicateWithinSpecifications['specification_file_version_ids'][] = $duplicateWithinSpecifications['specification_file_version_ids'][0];

        foreach ([
            ['payload' => $conditionAndSpecificationDuplicate, 'key' => 'duplicate-condition-specification-101', 'fileVersionId' => '88000000-0000-0000-0000-000000000011'],
            ['payload' => $duplicateWithinConditions, 'key' => 'duplicate-condition-list-101', 'fileVersionId' => '88000000-0000-0000-0000-000000000011'],
            ['payload' => $boqAndDrawingDuplicate, 'key' => 'duplicate-boq-drawing-101', 'fileVersionId' => '88000000-0000-0000-0000-000000000001'],
            ['payload' => $conditionAndDrawingDuplicate, 'key' => 'duplicate-condition-drawing-101', 'fileVersionId' => '88000000-0000-0000-0000-000000000001'],
            ['payload' => $specificationAndDrawingDuplicate, 'key' => 'duplicate-specification-drawing-101', 'fileVersionId' => '88000000-0000-0000-0000-000000000001'],
            ['payload' => $duplicateWithinSpecifications, 'key' => 'duplicate-specification-list-101', 'fileVersionId' => $duplicateWithinSpecifications['specification_file_version_ids'][0]],
        ] as $case) {
            $this->postJson($this->url(), $case['payload'], ['Idempotency-Key' => $case['key']])
                ->assertUnprocessable()
                ->assertJsonPath('error.code', 'TENDER_GUARD_FAILED')
                ->assertJsonFragment(['type' => 'file-version-duplicated', 'fileVersionId' => $case['fileVersionId']]);
        }

        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_package_file_versions', 0);
        $this->assertDatabaseCount('tender_package_design_freezes', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_prequalification_windows_must_be_ordered_and_in_the_future(): void
    {
        $payload = $this->payload();
        $payload['prequalification']['initial_deadline'] = '2026-10-28T09:00:00+03:00';
        $payload['prequalification']['resubmission_deadline'] = '2026-10-27T09:00:00+03:00';
        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'invalid-prequal-window'])
            ->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_GUARD_FAILED');
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_prequalification_configurations', 0);
    }

    public function test_package_without_a_bid_bond_does_not_require_bid_bond_evidence(): void
    {
        $payload = $this->payload();
        $payload['bid_bond_required'] = false;
        $payload['bid_bond_requirement_text'] = null;
        unset($payload['required_evidence_formats']['bidBond']);
        unset($payload['required_evidence_expiry']['bidBond']);
        $response = $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'publish-no-bond'])->assertCreated();
        $configuration = DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', $response->json('data.record.recordId'))
            ->first();

        self::assertFalse((bool) $configuration->bid_bond_required);
        self::assertNull($configuration->bid_bond_requirement_text);
        self::assertSame([
            'companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter',
        ], json_decode($configuration->required_evidence_kinds, true, 512, JSON_THROW_ON_ERROR));
        self::assertArrayNotHasKey('bidBond', json_decode($configuration->required_evidence_formats, true, 512, JSON_THROW_ON_ERROR));
        self::assertArrayNotHasKey('bidBond', json_decode($configuration->required_evidence_expiry, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_owner_publishes_package_specific_evidence_requirements_and_resubmission_rule(): void
    {
        $payload = $this->payload();
        $payload['prequalification']['resubmission_rule'] = 'after_fail_until_deadline';

        $response = $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'package-specific-prequal-001'])
            ->assertCreated();
        $configuration = DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', $response->json('data.record.recordId'))
            ->first();

        self::assertSame([
            'companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter', 'bidBond',
        ], json_decode($configuration->required_evidence_kinds, true, 512, JSON_THROW_ON_ERROR));
        self::assertSame('after_fail_until_deadline', $configuration->resubmission_rule);
    }

    public function test_owner_can_publish_a_package_that_disallows_resubmission(): void
    {
        $payload = $this->payload();
        $payload['prequalification']['resubmission_rule'] = 'not_allowed';

        $response = $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'package-resubmission-not-allowed-001'])
            ->assertCreated();

        self::assertSame('not_allowed', DB::table('tender_prequalification_configurations')
            ->where('tender_package_id', $response->json('data.record.recordId'))
            ->value('resubmission_rule'));
    }

    public function test_package_publication_rejects_non_ba_t04_evidence_kinds_and_invalid_formats(): void
    {
        $payload = $this->payload();
        unset($payload['required_evidence_formats']['bidBond']);

        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'publish-missing-format-kind'])
            ->assertUnprocessable()
            ->assertJsonPath('error.blockers.0.type', 'prequalification-evidence-formats-incomplete');

        $payload = $this->payload();
        $payload['required_evidence_formats']['specialistCertification'] = ['application/pdf'];
        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'publish-unknown-format-kind'])
            ->assertUnprocessable()
            ->assertJsonPath('error.blockers.0.type', 'prequalification-evidence-formats-incomplete');

        $payload = $this->payload();
        $payload['required_evidence_formats']['financialStatements'] = ['not-a-mime-type'];
        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'publish-invalid-format-value'])
            ->assertUnprocessable()
            ->assertJsonPath('error.blockers.0.type', 'prequalification-evidence-formats-incomplete');

        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_prequalification_configurations', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_publication_requires_owner_supplied_penalty_terms_without_calculating_them(): void
    {
        $payload = $this->payload();
        unset($payload['proposed_penalty_text']);

        $this->postJson($this->url(), $payload, ['Idempotency-Key' => 'publish-missing-penalty-terms'])
            ->assertUnprocessable();
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_prequalification_configurations', 0);
    }

    public function test_published_issue_and_its_pinned_manifest_are_immutable(): void
    {
        $packageId = $this->publish('immutable-issue-101')->assertCreated()->json('data.record.recordId');

        try {
            DB::table('tender_packages')->where('id', $packageId)->update(['state' => 'closed']);
            $this->fail('The published tender issue must not be updated.');
        } catch (QueryException) {
            // The database trigger is the authoritative immutability boundary.
        }
        try {
            DB::table('tender_package_file_versions')->where('tender_package_id', $packageId)->delete();
            $this->fail('The issued file-version manifest must not be deleted.');
        } catch (QueryException) {
            // The database trigger is the authoritative immutability boundary.
        }
    }

    public function test_unfreeze_blocks_new_publication_without_rewriting_an_already_published_tender_pin(): void
    {
        $publishedPackageId = $this->publish('published-before-unfreeze')->assertCreated()->json('data.record.recordId');
        $packageId = '87000000-0000-0000-0000-000000000001';
        $priorFreezeId = '8b000000-0000-0000-0000-000000000001';
        $unfreezer = User::factory()->create();
        $unfreezerAccountId = '65000000-0000-0000-0000-000000000002';
        CustomerAccount::query()->create(['id' => $unfreezerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner CEO', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $unfreezerAccountId, 'user_id' => $unfreezer->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000002', 'customer_account_id' => $unfreezerAccountId, 'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-ceo', 'permission_ids' => ['design.discipline.unfreeze'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::PUBLISHER_ACCOUNT_ID,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($unfreezer);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/design/disciplines/architectural/commands/unfreeze', [
            'commandId' => 'a5000000-0000-0000-0000-000000000101',
            'commandType' => 'design.discipline.unfreeze',
            'target' => ['recordType' => 'design.discipline-package', 'recordId' => $packageId, 'businessVersion' => 2],
            'expectedConcurrencyVersion' => 2,
            'fileVersionIds' => [],
            'reason' => 'Reopen the package after a formal coordination review.',
        ])->assertCreated();
        $this->assertDatabaseHas('design_discipline_unfreezes', ['prior_freeze_id' => $priorFreezeId, 'package_id' => $packageId]);
        $this->assertDatabaseHas('tender_packages', ['id' => $publishedPackageId, 'state' => 'published']);
        $this->assertDatabaseHas('tender_package_design_freezes', ['tender_package_id' => $publishedPackageId, 'design_package_id' => $packageId, 'design_business_version' => 2]);
        $this->assertDatabaseCount('tender_package_design_freezes', 5);

        Passport::actingAs($this->publisher);
        $this->publish('blocked-after-unfreeze')->assertUnprocessable()
            ->assertJsonPath('error.code', 'TENDER_GUARD_FAILED')
            ->assertJsonPath('error.blockers.0.discipline', 'architectural');
        $this->assertDatabaseCount('tender_packages', 1);
        $this->assertDatabaseHas('design_discipline_freezes', ['id' => $priorFreezeId, 'freeze_business_version' => 2]);
    }

    public function test_project_and_foreign_tenant_scopes_cannot_publish(): void
    {
        $otherProjectId = '75000000-0000-0000-0000-000000000099';
        Project::query()->create(['id' => $otherProjectId, 'label' => 'Synthetic Other Project', 'owner_company_id' => self::OWNER_COMPANY_ID, 'creator_customer_user_id' => $this->publisher->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:other-project:v1']]);
        $this->postJson('/api/v1/projects/'.$otherProjectId.'/tenders/commands/publish', $this->payload(), ['Idempotency-Key' => 'foreign-project-101'])->assertForbidden();

        $foreignUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => '65000000-0000-0000-0000-000000000098', 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Foreign Procurement Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => '65000000-0000-0000-0000-000000000098', 'user_id' => $foreignUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000098', 'customer_account_id' => '65000000-0000-0000-0000-000000000098', 'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => 'owner-procurement-manager', 'permission_ids' => ['tender.publish'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::PUBLISHER_ACCOUNT_ID,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($foreignUser);
        $this->publish('foreign-tenant-101')->assertForbidden();
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_identical_idempotent_replay_returns_original_result_and_changed_command_conflicts(): void
    {
        $first = $this->publish('tender-replay-101')->assertCreated();
        $this->publish('tender-replay-101')->assertOk()->assertJsonPath('data.record.recordId', $first->json('data.record.recordId'));
        $changed = $this->payload();
        $changed['scope'] = ['kind' => 'sections', 'section_refs' => ['STRUCTURE']];
        $this->postJson($this->url(), $changed, ['Idempotency-Key' => 'tender-replay-101'])->assertConflict()->assertJsonPath('error.code', 'COMMAND_ID_REUSED');
        $this->assertDatabaseCount('tender_packages', 1);
        $this->assertDatabaseHas('tender_package_commands', ['command_id' => 'tender-replay-101']);
        $this->assertDatabaseCount('tender_package_audits', 1);
        $this->assertSame(1, DB::table('outbox_messages')->where('event_type', 'not like', 'identity.%')->count());
    }

    public function test_publication_retry_denies_when_publisher_login_identity_is_revoked_inside_transaction(): void
    {
        $first = $this->publish('tender-replay-revoked-101')->assertCreated();
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->publisher->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::PUBLISHER_ACCOUNT_ID)->delete();
        });

        $this->publish('tender-replay-revoked-101')->assertForbidden();

        self::assertTrue($mappingRemoved, 'The retry must re-resolve the publisher identity inside its transaction.');
        $this->assertDatabaseCount('tender_packages', 1);
        $this->assertDatabaseCount('tender_prequalification_configurations', 1);
        $this->assertDatabaseCount('tender_package_commands', 1);
        $this->assertDatabaseCount('tender_package_audits', 1);
        $this->assertSame(1, DB::table('outbox_messages')->where('event_type', 'not like', 'identity.%')->count());
        $this->assertDatabaseHas('tender_packages', ['id' => $first->json('data.record.recordId'), 'state' => 'published']);
    }

    public function test_unauthorized_actor_cannot_publish(): void
    {
        $other = User::factory()->create();
        CustomerAccount::query()->create(['id' => '65000000-0000-0000-0000-000000000099', 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Unauthorised Account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => '65000000-0000-0000-0000-000000000099', 'user_id' => $other->id]);
        Passport::actingAs($other);
        $this->publish('unauthorized-101')->assertForbidden();
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_package_publication_denies_if_procurement_login_identity_disappears_inside_transaction(): void
    {
        $mappingRemoved = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$mappingRemoved): void {
            if ($mappingRemoved || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_account_login_identities')
                || ! in_array($this->publisher->id, $bindings, false)) {
                return;
            }

            $mappingRemoved = true;
            DB::table('customer_account_login_identities')->where('customer_account_id', self::PUBLISHER_ACCOUNT_ID)->delete();
        });

        $this->publish('identity-loss-publication-101')->assertForbidden();

        self::assertTrue($mappingRemoved, 'The test must remove the Procurement login mapping during package publication.');
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_prequalification_configurations', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_package_publication_denies_if_publisher_company_changes_inside_transaction(): void
    {
        $companyChanged = false;
        DB::connection()->beforeExecuting(function (string $query, array $bindings, $connection) use (&$companyChanged): void {
            if ($companyChanged || $connection->transactionLevel() < 2
                || ! str_contains($query, 'customer_accounts')
                || ! in_array(self::PUBLISHER_ACCOUNT_ID, $bindings, false)) {
                return;
            }

            $companyChanged = true;
            DB::table('customer_accounts')->where('id', self::PUBLISHER_ACCOUNT_ID)->update(['company_id' => self::CONSULTANT_COMPANY_ID]);
        });

        $this->publish('identity-company-remap-publication-101')->assertForbidden();

        self::assertTrue($companyChanged, 'The test must remap the publisher account during package publication.');
        $this->assertDatabaseCount('tender_packages', 0);
        $this->assertDatabaseCount('tender_prequalification_configurations', 0);
        $this->assertDatabaseCount('tender_package_commands', 0);
        $this->assertDatabaseCount('tender_package_audits', 0);
        $this->assertDatabaseCount('outbox_messages', 0);
    }

    public function test_invite_only_tender_is_seen_and_registered_only_by_invited_contractors(): void
    {
        [$invitedUser, $invitedCompany] = $this->contractor('Invited Builders', '56000000-0000-0000-0000-000000000001');
        [$otherUser] = $this->contractor('Other Builders', '56000000-0000-0000-0000-000000000002');

        $this->getJson('/api/v1/contractor-companies')->assertOk()
            ->assertJsonCount(2, 'data.items')->assertJsonPath('data.items.0.label', 'Invited Builders');
        $this->postJson($this->accessUrl(), ['visibility' => 'invited', 'companyIds' => [$invitedCompany]], ['Idempotency-Key' => 'tender-publish-invite'])
            ->assertOk()->assertJsonPath('data.companyCount', 1);
        $packageId = $this->publish('tender-publish-invite')->assertCreated()->json('data.record.recordId');

        $this->assertDatabaseHas('tender_access_settings', ['tender_package_id' => $packageId, 'visibility' => 'invited']);
        $this->assertDatabaseHas('tender_invitations', ['tender_package_id' => $packageId, 'company_id' => $invitedCompany, 'invited_by_account_id' => self::PUBLISHER_ACCOUNT_ID]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/tenders/'.$packageId.'/access')->assertOk()
            ->assertJsonPath('data.visibility', 'invited')->assertJsonPath('data.canInvite', true)
            ->assertJsonPath('data.invitations.0.label', 'Invited Builders')
            ->assertJsonPath('data.invitations.0.invitedBy', 'Synthetic Procurement Manager')
            ->assertJsonPath('data.invitations.0.registered', false);
        // The intent was used up: the same command id cannot change it now.
        $this->postJson($this->accessUrl(), ['visibility' => 'public', 'companyIds' => []], ['Idempotency-Key' => 'tender-publish-invite'])->assertStatus(409);

        Passport::actingAs($invitedUser);
        $this->getJson('/api/v1/tenders/opportunities')->assertOk()->assertJsonPath('data.0.tender_id', $packageId);
        Passport::actingAs($otherUser);
        $this->getJson('/api/v1/tenders/opportunities')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/v1/tenders/'.$packageId.'/commands:register', ['expected_concurrency_version' => 1, 'business_version' => 1], ['Idempotency-Key' => 'register-not-invited'])
            ->assertNotFound();
        $this->assertDatabaseCount('tender_registrations', 0);
        // Nobody but the owner's procurement manager reads or changes the access list.
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/tenders/'.$packageId.'/access')->assertNotFound();
        $this->getJson('/api/v1/contractor-companies')->assertNotFound();
    }

    public function test_more_companies_can_be_invited_until_prequalification_closes(): void
    {
        [, $first] = $this->contractor('First Builders', '56000000-0000-0000-0000-000000000003');
        [$laterUser, $later] = $this->contractor('Later Builders', '56000000-0000-0000-0000-000000000004');
        $this->postJson($this->accessUrl(), ['visibility' => 'invited', 'companyIds' => [$first]], ['Idempotency-Key' => 'tender-publish-more'])->assertOk();
        $packageId = $this->publish('tender-publish-more')->assertCreated()->json('data.record.recordId');
        $invite = '/api/v1/projects/'.self::PROJECT_ID.'/tenders/'.$packageId.'/invitations';

        // Only active contractor companies, never the owner's own company.
        $this->postJson($invite, ['companyIds' => [self::CONSULTANT_COMPANY_ID]])->assertStatus(422);
        $this->postJson($invite, ['companyIds' => [self::OWNER_COMPANY_ID]])->assertStatus(422);
        $this->postJson($invite, ['companyIds' => [$later, $first]])->assertOk()->assertJsonCount(2, 'data.invitations');
        $this->assertDatabaseCount('tender_invitations', 2);
        Passport::actingAs($laterUser);
        $this->getJson('/api/v1/tenders/opportunities')->assertOk()->assertJsonPath('data.0.tender_id', $packageId);

        Passport::actingAs($this->publisher);
        DB::table('scoped_access_grants')->update(['effective_until' => now()->addDays(5)]);
        Carbon::setTestNow('2026-10-27 06:00:01');
        [, $late] = $this->contractor('Late Builders', '56000000-0000-0000-0000-000000000005');
        $this->postJson($invite, ['companyIds' => [$late]])->assertStatus(422)->assertJsonPath('error.code', 'INVITATIONS_CLOSED');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/tenders/'.$packageId.'/access')->assertOk()->assertJsonPath('data.canInvite', false);
    }

    public function test_a_public_tender_stays_visible_to_every_contractor_and_takes_no_invitations(): void
    {
        [$user, $company] = $this->contractor('Any Builders', '56000000-0000-0000-0000-000000000006');
        $this->postJson($this->accessUrl(), ['visibility' => 'invited', 'companyIds' => []], ['Idempotency-Key' => 'tender-publish-public'])->assertStatus(422);
        $this->postJson($this->accessUrl(), ['visibility' => 'public', 'companyIds' => [$company]], ['Idempotency-Key' => 'tender-publish-public'])->assertStatus(422);
        $this->postJson($this->accessUrl(), ['visibility' => 'public', 'companyIds' => []], ['Idempotency-Key' => 'tender-publish-public'])->assertOk();
        $packageId = $this->publish('tender-publish-public')->assertCreated()->json('data.record.recordId');

        $this->assertDatabaseCount('tender_access_settings', 0);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/tenders/'.$packageId.'/invitations', ['companyIds' => [$company]])
            ->assertStatus(422)->assertJsonPath('error.code', 'INVITATIONS_CLOSED');
        Passport::actingAs($user);
        $this->getJson('/api/v1/tenders/opportunities')->assertOk()->assertJsonPath('data.0.tender_id', $packageId);
    }

    public function test_owner_invites_an_outside_contractor_by_email_and_it_gets_an_account_with_a_password_to_change(): void
    {
        Mail::fake();
        [$existingUser, $existingCompany] = $this->contractor('Known Builders', '56000000-0000-0000-0000-000000000007');
        $invitees = [
            ['email' => ' New.Builder@Example.TEST ', 'companyName' => 'New Builders'],
            ['email' => strtoupper($existingUser->email), 'companyName' => 'Typed name is ignored'],
        ];
        $this->postJson($this->accessUrl(), ['visibility' => 'invited', 'companyIds' => [], 'invitees' => $invitees, 'message' => 'Please price the whole works.'],
            ['Idempotency-Key' => 'tender-publish-outside'])->assertOk()->assertJsonPath('data.companyCount', 2);
        Mail::assertNothingQueued();
        $packageId = $this->publish('tender-publish-outside')->assertCreated()->json('data.record.recordId');

        $person = User::query()->where('email', 'new.builder@example.test')->firstOrFail();
        $this->assertTrue((bool) $person->must_change_password);
        $account = CustomerAccount::query()->whereHas('company', fn ($query) => $query->where('label', 'New Builders'))->firstOrFail();
        $this->assertSame(['Contractor'], $account->company->company_types);
        $this->assertSame(['COMPANY_ADMINISTRATOR', 'COMPANY_BILLING_ADMINISTRATOR'], $account->company_capabilities);
        $this->assertDatabaseHas('customer_account_login_identities', ['customer_account_id' => $account->id, 'user_id' => $person->id]);
        $this->assertSame(['contractor-contracts-manager', 'contractor-estimator'], DB::table('scoped_access_grants')
            ->where('customer_account_id', $account->id)->where('scope_kind', 'tender')->where('scope_tender_id', $packageId)
            ->where('scope_project_id', self::PROJECT_ID)->orderBy('role_id')->pluck('role_id')->all());
        $this->assertDatabaseHas('tender_invitations', ['tender_package_id' => $packageId, 'company_id' => $account->company_id, 'invited_email' => 'new.builder@example.test', 'account_created' => true]);
        $this->assertDatabaseHas('tender_invitations', ['tender_package_id' => $packageId, 'company_id' => $existingCompany, 'account_created' => false]);

        Mail::assertQueued(TenderInvitationMail::class, 2);
        Mail::assertQueued(TenderInvitationMail::class, function (TenderInvitationMail $mail) use ($person): bool {
            return $mail->hasTo('new.builder@example.test') && $mail->password !== null && strlen($mail->password) === 16
                && \Illuminate\Support\Facades\Hash::check($mail->password, $person->password)
                && $mail->message === 'Please price the whole works.' && $mail->companyLabel === 'New Builders';
        });
        Mail::assertQueued(TenderInvitationMail::class, fn (TenderInvitationMail $mail): bool => $mail->hasTo(strtolower($existingUser->email)) && $mail->password === null && $mail->companyLabel === 'Known Builders');

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/tenders/'.$packageId.'/access')->assertOk()
            ->assertJsonCount(2, 'data.invitations')->assertJsonFragment(['email' => 'new.builder@example.test', 'accountCreated' => true]);

        Passport::actingAs($person);
        $this->getJson('/api/v1/me/password-status')->assertOk()->assertJsonPath('data.mustChange', true);
        $this->getJson('/api/v1/tenders/opportunities')->assertOk()->assertJsonPath('data.0.tender_id', $packageId);
        $emailed = Mail::queued(TenderInvitationMail::class, fn (TenderInvitationMail $mail): bool => $mail->hasTo('new.builder@example.test'))->first()->password;
        $this->postJson('/api/v1/me/password', ['current_password' => $emailed, 'password' => 'A-new-strong-pass-2027', 'password_confirmation' => 'A-new-strong-pass-2027'])
            ->assertSuccessful();
        $this->assertFalse((bool) $person->fresh()->must_change_password);

        // Spec 362: the new company fills in its own details; the already-known company is not asked.
        $this->getJson('/api/v1/me/company-setup')->assertOk()->assertJsonPath('data.required', true);
        $finish = '/api/v1/me/company-setup/commands:finish';
        $this->postJson($finish, ['record_version' => 0, 'name_en' => ' ', 'name_ar' => null, 'phone' => null, 'address' => null])
            ->assertStatus(422)->assertJsonPath('error.code', 'NAME_REQUIRED');
        $this->postJson($finish, ['record_version' => 0, 'name_en' => 'X'])->assertStatus(422);
        $this->postJson($finish, ['record_version' => 0, 'name_en' => 'New Builders Egypt S.A.E.', 'name_ar' => 'نيو بيلدرز مصر',
            'phone' => '+20 2 1234 5678', 'address' => 'New Cairo'])->assertOk()
            ->assertJsonPath('data.name_ar', 'نيو بيلدرز مصر')->assertJsonPath('data.company_label', 'New Builders Egypt S.A.E.');
        $this->assertSame('New Builders Egypt S.A.E.', $account->fresh()->label);
        $this->getJson('/api/v1/me/company-setup')->assertOk()->assertJsonPath('data.required', false);
        $this->postJson($finish, ['record_version' => 1, 'name_en' => 'Again', 'name_ar' => null, 'phone' => null, 'address' => null])
            ->assertStatus(409)->assertJsonPath('error.code', 'ALREADY_DONE');
        Passport::actingAs($existingUser);
        $this->getJson('/api/v1/me/company-setup')->assertOk()->assertJsonPath('data.required', false);
    }

    public function test_an_email_of_someone_who_is_not_a_contractor_is_refused_and_invite_more_takes_emails(): void
    {
        Mail::fake();
        [, $first] = $this->contractor('First Builders', '56000000-0000-0000-0000-000000000008');
        $this->postJson($this->accessUrl(), ['visibility' => 'invited', 'companyIds' => [], 'invitees' => [['email' => $this->publisher->email, 'companyName' => 'Mine']]],
            ['Idempotency-Key' => 'tender-publish-mixed'])->assertStatus(422)->assertJsonPath('error.code', 'EMAIL_IN_USE');
        $this->postJson($this->accessUrl(), ['visibility' => 'invited', 'companyIds' => [], 'invitees' => [['email' => 'not-an-email', 'companyName' => 'X Co']]],
            ['Idempotency-Key' => 'tender-publish-mixed'])->assertStatus(422);
        $this->postJson($this->accessUrl(), ['visibility' => 'public', 'companyIds' => [], 'invitees' => [['email' => 'a@example.test', 'companyName' => 'A Co']]],
            ['Idempotency-Key' => 'tender-publish-mixed'])->assertStatus(422);
        $this->postJson($this->accessUrl(), ['visibility' => 'invited', 'companyIds' => [$first]], ['Idempotency-Key' => 'tender-publish-mixed'])->assertOk();
        $packageId = $this->publish('tender-publish-mixed')->assertCreated()->json('data.record.recordId');
        Mail::assertNothingQueued();

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/tenders/'.$packageId.'/invitations',
            ['companyIds' => [], 'invitees' => [['email' => 'late@example.test', 'companyName' => 'Late Builders']], 'message' => null])
            ->assertOk()->assertJsonCount(2, 'data.invitations');
        Mail::assertQueued(TenderInvitationMail::class, fn (TenderInvitationMail $mail): bool => $mail->hasTo('late@example.test') && $mail->password !== null);
        $this->assertTrue((bool) User::query()->where('email', 'late@example.test')->value('must_change_password'));
    }

    public function test_the_publisher_gets_their_role_on_the_new_tender_for_as_long_as_their_project_role(): void
    {
        $packageId = $this->publish('tender-publish-own-role')->assertCreated()->json('data.record.recordId');
        $source = DB::table('scoped_access_grants')->where('customer_account_id', self::PUBLISHER_ACCOUNT_ID)
            ->where('role_id', 'owner-procurement-manager')->where('scope_kind', 'project')->first();
        $grant = DB::table('scoped_access_grants')->where('customer_account_id', self::PUBLISHER_ACCOUNT_ID)
            ->where('scope_kind', 'tender')->where('scope_tender_id', $packageId)->first();
        $this->assertNotNull($grant);
        $this->assertSame('owner-procurement-manager', $grant->role_id);
        $this->assertSame(self::PROJECT_ID, $grant->scope_project_id);
        $this->assertSame((string) $source->effective_until, (string) $grant->effective_until);
        $this->assertContains('tender.opening.configure', json_decode((string) $grant->permission_ids, true));
        $this->assertDatabaseHas('identity_access_audits', ['scoped_access_grant_id' => $grant->id, 'action' => 'identity.access-grant.issued']);

        $this->publish('tender-publish-own-role')->assertOk();
        $this->assertSame(1, DB::table('scoped_access_grants')->where('customer_account_id', self::PUBLISHER_ACCOUNT_ID)
            ->where('scope_kind', 'tender')->where('scope_tender_id', $packageId)->count());
    }

    /** @return array{0:User,1:string} */
    private function contractor(string $label, string $companyId): array
    {
        Company::query()->create(['id' => $companyId, 'label' => $label, 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create(['id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $label.' manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);

        return [$user, $companyId];
    }

    private function accessUrl(): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/tender-access-intents';
    }

    private function grantPublisher(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '95000000-0000-0000-0000-000000000001', 'customer_account_id' => self::PUBLISHER_ACCOUNT_ID, 'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-procurement-manager', 'permission_ids' => ['tender.publish'], 'context' => [],
            'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::PUBLISHER_ACCOUNT_ID,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
    }

    private function freezeAllDisciplines(): void
    {
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $index => $discipline) {
            $drawingId = sprintf('85000000-0000-0000-0000-%012d', $index + 1);
            $revisionId = sprintf('86000000-0000-0000-0000-%012d', $index + 1);
            $packageId = sprintf('87000000-0000-0000-0000-%012d', $index + 1);
            $fileVersionId = sprintf('88000000-0000-0000-0000-%012d', $index + 1);
            DB::table('design_project_disciplines')->insert(['id' => $packageId, 'project_id' => self::PROJECT_ID, 'discipline' => $discipline, 'state' => 'frozen', 'lead_customer_account_id' => null, 'record_version' => 2, 'business_revision' => 2, 'command_id' => sprintf('8d000000-0000-0000-0000-%012d', $index + 1), 'command_fingerprint' => hash('sha256', 'package-'.$discipline), 'configured_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('design_drawings')->insert(['id' => $drawingId, 'project_id' => self::PROJECT_ID, 'discipline' => $discipline, 'drawing_number' => 'D-'.$index, 'drawing_number_normalized' => 'D-'.$index, 'title' => 'Synthetic Drawing', 'drawing_type' => 'plan', 'scale' => '1:100', 'status' => 'approved', 'command_id' => sprintf('89000000-0000-0000-0000-%012d', $index + 1), 'command_fingerprint' => hash('sha256', $discipline), 'registered_by_customer_account_id' => self::PUBLISHER_ACCOUNT_ID, 'record_version' => 1, 'business_revision' => 1, 'registered_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('design_drawing_revisions')->insert(['id' => $revisionId, 'project_id' => self::PROJECT_ID, 'drawing_id' => $drawingId, 'discipline' => $discipline, 'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => $fileVersionId, 'evidence_ref' => json_encode(['fileVersionId' => $fileVersionId], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::PUBLISHER_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'evidence_uploader_actor_id' => self::PUBLISHER_ACCOUNT_ID, 'evidence_uploaded_at' => now(), 'status' => 'approved', 'record_version' => 1, 'business_revision' => 1, 'command_id' => sprintf('8a000000-0000-0000-0000-%012d', $index + 1), 'command_fingerprint' => hash('sha256', 'rev-'.$discipline), 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            $snapshot = [['drawingId' => $drawingId, 'revisionId' => $revisionId, 'businessVersion' => 1, 'fileVersionId' => $fileVersionId]];
            DB::table('design_discipline_freezes')->insert(['id' => sprintf('8b000000-0000-0000-0000-%012d', $index + 1), 'project_id' => self::PROJECT_ID, 'package_id' => $packageId, 'discipline' => $discipline, 'freeze_business_version' => 2, 'included_revision_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR), 'frozen_by_customer_account_id' => self::PUBLISHER_ACCOUNT_ID, 'role_reference' => 'owner-ceo', 'command_id' => sprintf('8c000000-0000-0000-0000-%012d', $index + 1), 'command_fingerprint' => hash('sha256', 'freeze-'.$discipline), 'frozen_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            $this->fileVersion($fileVersionId, $revisionId, 'design-drawing-revision');
        }
        $this->projectDocument('88000000-0000-0000-0000-000000000010', '89000000-0000-0000-0000-000000000010', 'boq', 'Synthetic BOQ');
        $this->projectDocument('88000000-0000-0000-0000-000000000011', '89000000-0000-0000-0000-000000000011', 'conditions', 'Synthetic conditions');
        $this->projectDocument('88000000-0000-0000-0000-000000000012', '89000000-0000-0000-0000-000000000012', 'specifications', 'Synthetic specification');
    }

    private function projectDocument(string $fileVersionId, string $documentId, string $kind, string $title): void
    {
        $this->fileVersion($fileVersionId, $documentId, 'project-document');
        DB::table('project_documents')->insert([
            'id' => $documentId, 'project_id' => self::PROJECT_ID, 'owner_company_id' => self::OWNER_COMPANY_ID,
            'document_kind' => $kind, 'title' => $title, 'current_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('project_document_versions')->insert([
            'id' => (string) Str::uuid(), 'project_document_id' => $documentId, 'business_version' => 1,
            'file_version_id' => $fileVersionId, 'uploaded_by_customer_account_id' => self::PUBLISHER_ACCOUNT_ID,
            'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function fileVersion(string $fileVersionId, string $ownerId, string $ownerType): void
    {
        DB::table('controlled_file_versions')->insert(['id' => 'file:'.$fileVersionId, 'file_version_id' => $fileVersionId, 'file_id' => str_replace('880', '990', $fileVersionId), 'filename' => 'synthetic.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::PUBLISHER_ACCOUNT_ID, 'uploader_company_id' => self::OWNER_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'object:'.$fileVersionId, 'checksum_sha256' => hash('sha256', $fileVersionId), 'project_id' => self::PROJECT_ID, 'scope_company_id' => null, 'scope_contract_id' => null, 'scope_tender_id' => null, 'owning_record_type' => $ownerType, 'owning_record_id' => $ownerId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now()]);
    }

    /** @return TestResponse<Response> */
    private function publish(string $key): TestResponse
    {
        return $this->postJson($this->url(), $this->payload(), ['Idempotency-Key' => $key]);
    }

    /** @return array<string,mixed> */
    private function payload(): array
    {
        return [
            'work_field_id' => self::WORK_FIELD_ID,
            'scope' => ['kind' => 'full_project', 'section_refs' => []],
            'boq_file_version_id' => '88000000-0000-0000-0000-000000000010',
            'condition_file_version_ids' => ['88000000-0000-0000-0000-000000000011'],
            'specification_file_version_ids' => ['88000000-0000-0000-0000-000000000012'],
            'proposed_penalty_text' => 'Supplier-provided proposed penalty text only.',
            'bid_bond_required' => true,
            'bid_bond_requirement_text' => 'Provide a valid bid bond for this package.',
            'required_evidence_formats' => [
                'companyRegistration' => ['application/pdf'],
                'projectHistory' => ['application/pdf'],
                'employeeCount' => ['application/pdf'],
                'equipment' => ['application/pdf'],
                'financialStatements' => ['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
                'solvencyLetter' => ['application/pdf'],
                'bidBond' => ['application/pdf'],
            ],
            'required_evidence_expiry' => [
                'companyRegistration' => true,
                'projectHistory' => false,
                'employeeCount' => false,
                'equipment' => false,
                'financialStatements' => false,
                'solvencyLetter' => false,
                'bidBond' => true,
            ],
            'prequalification' => [
                'initial_deadline' => '2026-10-27T09:00:00+03:00',
                'resubmission_deadline' => '2026-10-28T09:00:00+03:00',
                'resubmission_rule' => 'after_fail_until_deadline',
            ],
            'bid_deadline' => '2026-10-29T09:00:00+03:00',
            'opening_at' => '2026-10-30T09:00:00+03:00',
        ];
    }

    private function url(): string
    {
        return '/api/v1/projects/'.self::PROJECT_ID.'/tenders/commands/publish';
    }
}
