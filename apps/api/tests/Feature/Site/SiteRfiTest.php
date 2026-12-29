<?php

namespace Tests\Feature\Site;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Repositories\Contracts\PrivateEvidenceDeliveryRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\StoredEvidenceObjectVersion;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountLoginIdentityRepository;
use App\Modules\ProjectNotifications\Mail\DailyDigestMail;
use App\Modules\ProjectNotifications\Services\DailyDigests;
use App\Modules\ProjectNotifications\Services\DigestWarnings;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Contracts\SiteAcceptedQuantityForPaymentReader;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Site\Services\ListSiteNotifications;
use App\Modules\Site\Services\MaterializeInAppNotification;
use App\Modules\Site\Services\MaterializeSiteRfiAnswerProjectNotification;
use App\Modules\Site\Services\RecordSiteNotification;
use App\Support\Json;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class SiteRfiTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const PROJECT_ID = '71000000-0000-0000-0000-000000000001';

    private const CONTRACT_ID = '72000000-0000-0000-0000-000000000001';

    private const CONTRACTOR_COMPANY_ID = '73000000-0000-0000-0000-000000000001';

    private const OWNER_COMPANY_ID = '73000000-0000-0000-0000-000000000002';

    private const CONTRACTOR_ACCOUNT_ID = '74000000-0000-0000-0000-000000000001';

    private const CONSULTANT_COMPANY_ID = '73000000-0000-0000-0000-000000000003';

    private const DOCUMENT_CONTROLLER_ACCOUNT_ID = '74000000-0000-0000-0000-000000000002';

    private const EXECUTION_ENGINEER_ACCOUNT_ID = '74000000-0000-0000-0000-000000000003';

    private const DESIGN_ACCOUNT_ID = '74000000-0000-0000-0000-000000000004';

    private User $documentControllerUser;

    private User $contractorUser;

    private User $executionEngineerUser;

    private User $designUser;

    protected function setUp(): void
    {
        parent::setUp();

        Company::query()->create(['id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        $user = $this->contractorUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Site Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'user_id' => $user->id]);
        $this->documentControllerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Document Controller', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'user_id' => $this->documentControllerUser->id]);
        $this->executionEngineerUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Execution Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'user_id' => $this->executionEngineerUser->id]);
        $this->designUser = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::DESIGN_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Design Consultant', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::DESIGN_ACCOUNT_ID, 'user_id' => $this->designUser->id]);
        Project::query()->create(['id' => self::PROJECT_ID, 'label' => 'Synthetic RFI Project', 'owner_company_id' => self::OWNER_COMPANY_ID, 'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:site-rfi:v1']]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT_ID, 'project_id' => self::PROJECT_ID, 'owner_company_id' => self::OWNER_COMPANY_ID, 'awarded_company_id' => self::CONTRACTOR_COMPANY_ID,
            'tender_package_id' => '75000000-0000-0000-0000-000000000001', 'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '75000000-0000-0000-0000-000000000002', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '76000000-0000-0000-0000-000000000001', 'state' => 'Active', 'programme_status' => 'PendingApproval', 'site_activation' => 'Available', 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->seedCompletedSiteHandover();
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY_ID, self::CONTRACTOR_ACCOUNT_ID);
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY_ID, '74000000-0000-0000-0000-000000000005');
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY_ID, self::DOCUMENT_CONTROLLER_ACCOUNT_ID);
        DB::table('site_contractor_drawings')->insert([
            'id' => '77000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'contractor_company_id' => self::CONTRACTOR_COMPANY_ID,
            'design_drawing_id' => '84000000-0000-0000-0000-000000000001', 'design_revision_id' => '84000000-0000-0000-0000-000000000003', 'design_revision_business_version' => 1, 'design_file_version_id' => '85000000-0000-0000-0000-000000000001', 'file_version_id' => '79000000-0000-0000-0000-000000000002',
            'evidence_ref' => json_encode(['fileVersionId' => '79000000-0000-0000-0000-000000000002', 'owningBusinessVersion' => ['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'discipline' => 'Structural', 'drawing_number' => 'S-100', 'title' => 'Column details', 'status' => 'approved-for-field',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'reviewed_by_customer_account_id' => null, 'review_reason' => null, 'submitted_at' => now(), 'reviewed_at' => null, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => '79000000-0000-0000-0000-000000000002', 'file_version_id' => '79000000-0000-0000-0000-000000000002', 'file_id' => '79000000-0000-0000-0000-000000000003',
            'filename' => 'contractor-site.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID, 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID,
            'server_recorded_at' => now(), 'object_version_id' => 'contractor-site-v1', 'checksum_sha256' => str_repeat('e', 64), 'project_id' => self::PROJECT_ID,
            'owning_record_type' => 'shop-drawing', 'owning_record_id' => '77000000-0000-0000-0000-000000000001', 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now(),
        ]);
        DB::table('execution_appointments')->insert(['id' => '82000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000001', 'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'role_id' => 'contractor-site-engineer', 'permission_ids' => ['site.rfi.submit'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        foreach ([[self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant-document-controller', ['site.rfi.assign'], '80000000-0000-0000-0000-000000000002'], [self::EXECUTION_ENGINEER_ACCOUNT_ID, 'execution-site-engineer', ['site.rfi.receive'], '80000000-0000-0000-0000-000000000003']] as [$accountId, $roleId, $permissions, $grantId]) {
            ScopedAccessGrant::query()->create(['id' => $grantId, 'customer_account_id' => $accountId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => $roleId, 'permission_ids' => $permissions, 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted', 'routed']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        }
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000004', 'customer_account_id' => self::DESIGN_ACCOUNT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'consultant-discipline-engineer', 'permission_ids' => ['site.rfi.respond'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['routed']], 'scope_kind' => 'project', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        DB::table('design_appointments')->insert(['id' => '83000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID, 'source_agreement_ref' => 'fixture:agreement', 'source_ref' => 'fixture:appointment', 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'authorised_role_ids' => json_encode(['consultant-discipline-engineer'], JSON_THROW_ON_ERROR), 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('design_drawings')->insert(['id' => '84000000-0000-0000-0000-000000000001', 'project_id' => self::PROJECT_ID, 'discipline' => 'Structural', 'drawing_number' => 'S-100', 'drawing_number_normalized' => 'S-100', 'title' => 'Column detail', 'drawing_type' => 'Construction', 'scale' => null, 'status' => 'approved', 'command_id' => '84000000-0000-0000-0000-000000000002', 'command_fingerprint' => str_repeat('a', 64), 'registered_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'record_version' => 1, 'business_revision' => 1, 'registered_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('design_drawing_revisions')->insert(['id' => '84000000-0000-0000-0000-000000000003', 'project_id' => self::PROJECT_ID, 'drawing_id' => '84000000-0000-0000-0000-000000000001', 'discipline' => 'Structural', 'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => '85000000-0000-0000-0000-000000000001', 'evidence_ref' => json_encode(['fileVersionId' => '85000000-0000-0000-0000-000000000001'], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'evidence_uploader_actor_id' => self::DESIGN_ACCOUNT_ID, 'evidence_uploaded_at' => now(), 'status' => 'approved', 'record_version' => 1, 'business_revision' => 1, 'command_id' => '84000000-0000-0000-0000-000000000004', 'command_fingerprint' => str_repeat('b', 64), 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('controlled_file_versions')->insert(['id' => 'design-rfi-evidence', 'file_version_id' => '85000000-0000-0000-0000-000000000001', 'file_id' => '85000000-0000-0000-0000-000000000002', 'filename' => 'design.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::DESIGN_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'design-rfi-v1', 'checksum_sha256' => str_repeat('c', 64), 'project_id' => self::PROJECT_ID, 'owning_record_type' => 'design-drawing-revision', 'owning_record_id' => '84000000-0000-0000-0000-000000000003', 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now()]);
        DB::table('design_revision_ceo_decisions')->insert(['id' => '84000000-0000-0000-0000-000000000005', 'project_id' => self::PROJECT_ID, 'drawing_id' => '84000000-0000-0000-0000-000000000001', 'revision_id' => '84000000-0000-0000-0000-000000000003', 'owner_company_id' => self::OWNER_COMPANY_ID, 'technical_signer_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'decided_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'decision' => 'approved', 'reason' => null, 'source_business_version' => 1, 'result_record_version' => 1, 'command_id' => '84000000-0000-0000-0000-000000000006', 'command_fingerprint' => str_repeat('d', 64), 'result' => '[]', 'decided_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($user);
    }

    public function test_owner_ceo_project_report_includes_open_manual_and_grade_d_ncrs_with_explicit_unassigned_severity(): void
    {
        $ownerUser = User::factory()->create();
        $ownerAccountId = '74000000-0000-0000-0000-000000000021';
        CustomerAccount::query()->create(['id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner CEO', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $ownerAccountId, 'user_id' => $ownerUser->id]);
        foreach ([
            ['id' => '80000000-0000-0000-0000-000000000021', 'role_id' => 'owner-ceo', 'permission_ids' => ['project.read'], 'scope_kind' => 'project', 'scope_contract_id' => null],
            ['id' => '80000000-0000-0000-0000-000000000022', 'role_id' => 'owner-ceo', 'permission_ids' => ['contract.read'], 'scope_kind' => 'contract', 'scope_contract_id' => self::CONTRACT_ID],
            ['id' => '80000000-0000-0000-0000-000000000023', 'role_id' => 'owner-ceo', 'permission_ids' => ['project.settings.manage'], 'scope_kind' => 'project', 'scope_contract_id' => null],
        ] as $grant) {
            ScopedAccessGrant::query()->create($grant + [
                'customer_account_id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'context' => [],
                'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
                'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
                'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => $ownerAccountId,
                'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
            ]);
        }

        $workItemId = '81000000-0000-0000-0000-000000000100';
        $inspectionId = '81000000-0000-0000-0000-000000000101';
        $gradeDecisionId = '81000000-0000-0000-0000-000000000102';
        $gradeNcrId = '81000000-0000-0000-0000-000000000103';
        DB::table('contract_work_items')->insert([
            'id' => $workItemId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'source_file_version_id' => '76000000-0000-0000-0000-000000000001', 'source_locator' => 'BOQ/1', 'item_code' => 'SYN-1',
            'description' => 'Synthetic column pour', 'discipline' => 'Structural', 'unit' => 'm3', 'location' => 'A1', 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_inspection_requests')->insert([
            'id' => $inspectionId, 'predecessor_inspection_request_id' => null, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'handover_id' => '79000000-0000-0000-0000-000000000004', 'handover_revision_id' => '79000000-0000-0000-0000-000000000005',
            'handover_business_version' => 1, 'contract_work_item_id' => $workItemId, 'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001',
            'drawing_business_version' => 1, 'location_grid' => 'A1', 'activity' => 'Column pour', 'discipline' => 'Structural', 'inspection_type' => 'standard',
            'state' => 'rejected', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_at' => now(), 'due_at' => now()->subHour(),
            'evidence_refs' => null, 'linked_rfi_answer_id' => null, 'linked_rfi_answer_business_version' => null, 'grade_d_ncr_id' => null,
            'inspection_number' => 1, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_inspection_grade_d_decisions')->insert([
            'id' => $gradeDecisionId, 'inspection_request_id' => $inspectionId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001', 'drawing_business_version' => 1,
            'inspected_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'execution_appointment_id' => '82000000-0000-0000-0000-000000000001', 'reason' => 'Synthetic failed inspection',
            'inspection_photo_evidence_refs' => '[]', 'inspected_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $staleHandoverInspectionId = '81000000-0000-0000-0000-000000000108';
        $staleHandoverDecisionId = '81000000-0000-0000-0000-000000000109';
        $staleHandoverNcrId = '81000000-0000-0000-0000-000000000110';
        DB::table('site_inspection_requests')->insert([
            'id' => $staleHandoverInspectionId, 'predecessor_inspection_request_id' => null, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'handover_id' => '79000000-0000-0000-0000-000000000099', 'handover_revision_id' => '79000000-0000-0000-0000-000000000005',
            'handover_business_version' => 0, 'contract_work_item_id' => $workItemId, 'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001',
            'drawing_business_version' => 1, 'location_grid' => 'A2', 'activity' => 'Superseded handover inspection', 'discipline' => 'Structural', 'inspection_type' => 'standard',
            'state' => 'rejected', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_at' => now(), 'due_at' => now()->subHour(),
            'evidence_refs' => null, 'linked_rfi_answer_id' => null, 'linked_rfi_answer_business_version' => null, 'grade_d_ncr_id' => null,
            'inspection_number' => 2, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_inspection_grade_d_decisions')->insert([
            'id' => $staleHandoverDecisionId, 'inspection_request_id' => $staleHandoverInspectionId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001', 'drawing_business_version' => 1,
            'inspected_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'execution_appointment_id' => '82000000-0000-0000-0000-000000000001', 'reason' => 'Superseded handover inspection',
            'inspection_photo_evidence_refs' => '[]', 'inspected_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        // With no open NCR yet, the severity map must still be a JSON object: the web reader rejects `[]`.
        Passport::actingAs($ownerUser);
        $today = Carbon::now('Africa/Cairo')->toDateString();
        $emptyReport = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$today.'&to='.$today)->assertOk();
        self::assertStringContainsString('"openNcrsBySeverity":{}', (string) $emptyReport->getContent());
        DB::table('site_ncrs')->insert([
            'id' => $staleHandoverNcrId, 'grade_d_decision_id' => $staleHandoverDecisionId, 'inspection_request_id' => $staleHandoverInspectionId,
            'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'contract_work_item_id' => $workItemId,
            'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001', 'drawing_business_version' => 1, 'discipline' => 'Structural',
            'location_grid' => 'A2', 'reason' => 'Superseded handover source', 'inspection_photo_evidence_refs' => '[]',
            'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $historicalInspectionId = '81000000-0000-0000-0000-000000000111';
        $historicalDecisionId = '81000000-0000-0000-0000-000000000112';
        $historicalNcrId = '81000000-0000-0000-0000-000000000113';
        DB::table('site_inspection_requests')->insert([
            'id' => $historicalInspectionId, 'predecessor_inspection_request_id' => null, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'handover_id' => '79000000-0000-0000-0000-000000000004', 'handover_revision_id' => '79000000-0000-0000-0000-000000000005',
            'handover_business_version' => 1, 'contract_work_item_id' => $workItemId, 'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001',
            'drawing_business_version' => 1, 'location_grid' => 'A3', 'activity' => 'Earlier inspection, current handover', 'discipline' => 'Structural', 'inspection_type' => 'standard',
            'state' => 'rejected', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_at' => now()->subDays(10), 'due_at' => now()->subDays(11),
            'evidence_refs' => null, 'linked_rfi_answer_id' => null, 'linked_rfi_answer_business_version' => null, 'grade_d_ncr_id' => null,
            'inspection_number' => 3, 'business_version' => 1, 'record_version' => 1, 'created_at' => now()->subDays(10), 'updated_at' => now()->subDays(10),
        ]);
        DB::table('site_inspection_grade_d_decisions')->insert([
            'id' => $historicalDecisionId, 'inspection_request_id' => $historicalInspectionId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001', 'drawing_business_version' => 1,
            'inspected_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'execution_appointment_id' => '82000000-0000-0000-0000-000000000001', 'reason' => 'Historical inspection under current handover',
            'inspection_photo_evidence_refs' => '[]', 'inspected_at' => now()->subDays(10), 'business_version' => 1,
            'created_at' => now()->subDays(10), 'updated_at' => now()->subDays(10),
        ]);
        DB::table('site_ncrs')->insert([
            'id' => $historicalNcrId, 'grade_d_decision_id' => $historicalDecisionId, 'inspection_request_id' => $historicalInspectionId,
            'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'contract_work_item_id' => $workItemId,
            'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001', 'drawing_business_version' => 1, 'discipline' => 'Structural',
            'location_grid' => 'A3', 'reason' => 'Older still-open NCR from earlier current-handover inspection', 'inspection_photo_evidence_refs' => '[]',
            'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now()->subDays(10), 'business_version' => 1, 'created_at' => now()->subDays(10), 'updated_at' => now()->subDays(10),
        ]);
        DB::table('site_ncrs')->insert([
            'id' => $gradeNcrId, 'grade_d_decision_id' => $gradeDecisionId, 'inspection_request_id' => $inspectionId,
            'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'contract_work_item_id' => $workItemId,
            'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001', 'drawing_business_version' => 1, 'discipline' => 'Structural',
            'location_grid' => 'A1', 'reason' => 'Synthetic failed inspection', 'inspection_photo_evidence_refs' => '[]',
            'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now()->subDays(10), 'business_version' => 1, 'created_at' => now()->subDays(10), 'updated_at' => now()->subDays(10),
        ]);
        DB::table('site_manual_ncrs')->insert([
            'id' => '81000000-0000-0000-0000-000000000104', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'discipline' => 'Structural', 'location' => 'A1', 'description' => 'Synthetic manual NCR', 'severity' => 'major',
            'required_corrective_action' => 'Repair and submit evidence.', 'deadline_at' => now()->addDay(), 'evidence_refs' => '[]', 'origin' => 'manual',
            'state' => 'open', 'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now()->subDays(10), 'business_version' => 1, 'created_at' => now()->subDays(10), 'updated_at' => now()->subDays(10),
        ]);
        $closedManualNcrId = '81000000-0000-0000-0000-000000000116';
        DB::table('site_manual_ncrs')->insert([
            'id' => $closedManualNcrId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'discipline' => 'Structural', 'location' => 'A4', 'description' => 'Older closed manual NCR is excluded from the current snapshot.', 'severity' => 'critical',
            'required_corrective_action' => 'Already resolved.', 'deadline_at' => now()->subDays(8), 'evidence_refs' => '[]', 'origin' => 'manual',
            'state' => 'closed', 'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now()->subDays(10), 'business_version' => 1, 'created_at' => now()->subDays(10), 'updated_at' => now()->subDays(8),
        ]);
        DB::table('site_manual_ncrs')->insert([
            'id' => '81000000-0000-0000-0000-000000000107', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 0, 'discipline' => 'Structural', 'location' => 'A2', 'description' => 'Stale Contract version NCR must not enter the report.', 'severity' => 'critical',
            'required_corrective_action' => 'No current action.', 'deadline_at' => now()->addDay(), 'evidence_refs' => '[]', 'origin' => 'manual',
            'state' => 'open', 'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);

        Passport::actingAs($ownerUser);
        $date = Carbon::now('Africa/Cairo')->toDateString();
        $report = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)->assertOk();
        $report->assertJsonCount(3, 'data.openNcrs')
            ->assertJsonPath('data.counts.graded', 1)
            ->assertJsonPath('data.counts.gradeD', 1)
            ->assertJsonMissingPath('data.counts.overdue')
            ->assertJsonPath('data.consultantSla.overdue', 1)
            ->assertJsonPath('data.openNcrsBySeverity.major', 1)
            ->assertJsonPath('data.openNcrsBySeverity.unassigned', 2)
            ->assertJsonMissingPath('data.openNcrsBySeverity.critical')
            ->assertJsonMissing(['recordId' => '81000000-0000-0000-0000-000000000107'])
            ->assertJsonMissing(['recordId' => $staleHandoverNcrId])
            ->assertJsonMissing(['recordId' => $closedManualNcrId])
            ->assertJsonPath('data.alertRule.businessVersion', 0)
            ->assertJsonPath('data.alertRule.criticalSeverityLabels', null)
            ->assertJsonPath('data.alertRule.alertAboveCount', null)
            ->assertJsonPath('data.alertRule.canManage', true)
            ->assertJsonCount(2, 'data.alerts')
            ->assertJsonFragment(['code' => 'grade-d'])
            ->assertJsonFragment(['code' => 'consultant-sla-overdue-ratio']);
        $initialNcrs = collect($report->json('data.openNcrs'));
        $initialInspections = collect($report->json('data.inspections'));
        self::assertSame($inspectionId, $initialInspections->sole()['ref']['recordId']);
        self::assertSame($gradeDecisionId, $initialInspections->sole()['gradeDecisionRef']['recordId']);
        self::assertSame($gradeNcrId, $initialNcrs->firstWhere('source', 'grade-d')['ref']['recordId']);
        self::assertTrue($initialNcrs->contains(static fn (array $item): bool => ($item['ref']['recordId'] ?? null) === $gradeNcrId
            && ($item['source'] ?? null) === 'grade-d' && ($item['severity'] ?? null) === null
            && ($item['linkedInspectionId'] ?? null) === $inspectionId));
        self::assertTrue($initialNcrs->contains(static fn (array $item): bool => ($item['source'] ?? null) === 'manual'
            && ($item['severity'] ?? null) === 'major'
            && ($item['ref']['recordId'] ?? null) === '81000000-0000-0000-0000-000000000104'));
        self::assertSame(1, $report->json('data.openNcrsBySeverity.major'), 'An older still-open manual NCR remains in the current snapshot.');
        self::assertSame(2, $report->json('data.openNcrsBySeverity.unassigned'), 'Older Grade D NCRs remain in the current snapshot while open.');
        self::assertFalse(collect($report->json('data.inspections'))->contains(
            static fn (array $item): bool => ($item['ref']['recordId'] ?? null) === $historicalInspectionId,
        ));
        self::assertTrue(collect($report->json('data.openNcrs'))->contains(
            static fn (array $item): bool => ($item['ref']['recordId'] ?? null) === $historicalNcrId
                && ($item['linkedInspectionId'] ?? null) === $historicalInspectionId,
        ));

        $rulePayload = [
            'command_id' => 'site-quality-critical-rule-01', 'expected_business_version' => 0,
            'critical_severity_labels' => ['major'], 'alert_above_count' => 0,
        ];
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', $rulePayload)
            ->assertCreated()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.settings.businessVersion', 1)
            ->assertJsonPath('data.settings.criticalSeverityLabels.0', 'major')
            ->assertJsonPath('data.settings.alertAboveCount', 0)
            ->assertJsonPath('data.replayed', false);
        $replay = $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', $rulePayload);
        self::assertSame(200, $replay->getStatusCode(), $replay->getContent());
        $replay->assertJsonPath('data.replayed', true);
        $ruleAudit = DB::table('site_audits')->where('action', 'site.quality.alert-rule.configure')->first();
        self::assertNotNull($ruleAudit);
        $ruleOutbox = DB::table('outbox_messages')->where('event_id', $ruleAudit->id)->first();
        self::assertNotNull($ruleOutbox);
        DB::table('outbox_messages')->where('event_id', $ruleAudit->id)->delete();
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', $rulePayload)
            ->assertStatus(409);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SITE_QUALITY_SOURCE_UNAVAILABLE');
        DB::table('outbox_messages')->insert((array) $ruleOutbox);
        self::assertSame(1, DB::table('site_quality_alert_rule_versions')->where('project_id', self::PROJECT_ID)->count());
        self::assertSame(1, DB::table('site_quality_alert_rule_commands')->where('command_id', $rulePayload['command_id'])->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.quality.alert-rule.configure')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'site.quality.alert-rule.configured')->count());
        Passport::actingAs($this->contractorUser);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', $rulePayload)->assertForbidden();
        Passport::actingAs($ownerUser);

        $configuredReport = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)
            ->assertOk()->assertJsonPath('data.alertRule.businessVersion', 1);
        $criticalAlert = collect($configuredReport->json('data.alerts'))->firstWhere('code', 'critical-ncr-count');
        self::assertNotNull($criticalAlert);
        self::assertSame(1, $criticalAlert['openCount']);
        self::assertSame(['81000000-0000-0000-0000-000000000104'], array_column($criticalAlert['sourceRefs'], 'recordId'));
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', [
            'command_id' => 'ab', 'expected_business_version' => 0,
            'critical_severity_labels' => ['major'], 'alert_above_count' => 0,
        ])->assertStatus(422);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', [
            'command_id' => 'site-quality-critical-rule-overflow', 'expected_business_version' => 4_294_967_295,
            'critical_severity_labels' => ['major'], 'alert_above_count' => 0,
        ])->assertStatus(422);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', [
            'command_id' => 'site-quality-critical-rule-invalid', 'expected_business_version' => 1,
            'critical_severity_labels' => null, 'alert_above_count' => 1,
        ])->assertStatus(422);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', [
            'command_id' => 'site-quality-critical-rule-threshold-limit', 'expected_business_version' => 1,
            'critical_severity_labels' => ['major'], 'alert_above_count' => 1_000_001,
        ])->assertStatus(422);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', [
            'command_id' => 'site-quality-critical-rule-stale', 'expected_business_version' => 8,
            'critical_severity_labels' => ['major'], 'alert_above_count' => 0,
        ])->assertStatus(409);

        $clearPayload = [
            'command_id' => 'site-quality-critical-rule-clear', 'expected_business_version' => 1,
            'critical_severity_labels' => null, 'alert_above_count' => null,
        ];
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', $clearPayload)
            ->assertCreated()->assertJsonPath('data.settings.businessVersion', 2);
        $clearedReport = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)
            ->assertOk()->assertJsonPath('data.alertRule.businessVersion', 2);
        self::assertNotContains('critical-ncr-count', array_column($clearedReport->json('data.alerts'), 'code'));

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000023')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', $rulePayload)->assertForbidden();
        self::assertSame(2, DB::table('site_quality_alert_rule_versions')->where('project_id', self::PROJECT_ID)->count());
        self::assertSame(2, DB::table('site_audits')->where('action', 'site.quality.alert-rule.configure')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('event_type', 'site.quality.alert-rule.configured')->count());

        $responseId = '81000000-0000-0000-0000-000000000105';
        DB::table('site_grade_d_ncr_responses')->insert([
            'id' => $responseId, 'ncr_id' => $gradeNcrId, 'action_taken' => 'Synthetic corrective action complete.',
            'completed_at' => now(), 'submitted_at' => now(), 'evidence_refs' => '[]',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID,
            'business_version' => 1, 'created_at' => now(),
        ]);
        DB::table('site_grade_d_ncr_decisions')->insert([
            'id' => '81000000-0000-0000-0000-000000000106', 'ncr_id' => $gradeNcrId, 'response_id' => $responseId,
            'response_business_version' => 1, 'decision' => 'closed', 'reason' => 'Synthetic correction verified.', 'further_instructions' => null,
            'evidence_refs' => '[]', 'decided_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'decided_by_company_id' => self::CONSULTANT_COMPANY_ID, 'business_version' => 1, 'decided_at' => now(), 'created_at' => now(),
        ]);
        $closedGradeReport = $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)
            ->assertOk()
            ->assertJsonPath('data.openNcrsBySeverity.unassigned', 1)
            ->assertJsonCount(2, 'data.openNcrs')
            ->assertJsonMissing(['recordId' => $gradeNcrId]);
        $closedGradeReportItems = collect($closedGradeReport->json('data.openNcrs'));
        self::assertTrue($closedGradeReportItems->contains(static fn (array $item): bool => ($item['source'] ?? null) === 'manual'));
        self::assertTrue($closedGradeReportItems->contains(static fn (array $item): bool => ($item['ref']['recordId'] ?? null) === $historicalNcrId));

        DB::table('site_quality_alert_rule_versions')->insert([
            'id' => '81000000-0000-0000-0000-000000000114', 'project_id' => self::PROJECT_ID, 'business_version' => 3,
            'critical_severity_labels' => json_encode(null, JSON_THROW_ON_ERROR), 'alert_above_count' => null,
            'configured_by_customer_account_id' => $ownerAccountId, 'configured_at' => now(),
        ]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SITE_QUALITY_SOURCE_UNAVAILABLE');
        DB::table('site_quality_alert_rule_versions')->insert([
            'id' => '81000000-0000-0000-0000-000000000115', 'project_id' => self::PROJECT_ID, 'business_version' => 4,
            'critical_severity_labels' => json_encode('major', JSON_THROW_ON_ERROR), 'alert_above_count' => 0,
            'configured_by_customer_account_id' => $ownerAccountId, 'configured_at' => now(),
        ]);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)
            ->assertStatus(503)
            ->assertJsonPath('error.code', 'SITE_QUALITY_SOURCE_UNAVAILABLE');
    }

    public function test_site_rfi_storage_is_available_for_immutable_question_routing_answer_and_command_history(): void
    {
        self::assertTrue(Schema::hasTable('site_rfis'));
        self::assertTrue(Schema::hasTable('site_rfi_routes'));
        self::assertTrue(Schema::hasTable('site_rfi_answers'));
        self::assertTrue(Schema::hasColumn('site_rfi_answers', 'requires_reinspection'));
        self::assertTrue(Schema::hasTable('site_rfi_commands'));
    }

    public function test_owner_project_manager_with_project_and_contract_reads_can_configure_the_project_quality_alert(): void
    {
        $managerUser = User::factory()->create();
        $managerAccountId = '74000000-0000-0000-0000-000000000022';
        CustomerAccount::query()->create(['id' => $managerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Project Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $managerAccountId, 'user_id' => $managerUser->id]);

        foreach ([
            ['id' => '80000000-0000-0000-0000-000000000024', 'permission_ids' => ['project.read', 'project.settings.manage'], 'scope_kind' => 'project', 'scope_contract_id' => null],
            ['id' => '80000000-0000-0000-0000-000000000025', 'permission_ids' => ['contract.read'], 'scope_kind' => 'contract', 'scope_contract_id' => self::CONTRACT_ID],
        ] as $grant) {
            ScopedAccessGrant::query()->create($grant + [
                'customer_account_id' => $managerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'role_id' => 'owner-project-manager', 'context' => [],
                'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
                'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
                'effective_from' => now()->subDay(), 'effective_until' => now()->addDay(), 'grantor_customer_account_id' => $managerAccountId,
                'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
            ]);
        }

        Passport::actingAs($managerUser);
        $date = Carbon::now('Africa/Cairo')->toDateString();
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-dashboard?from='.$date.'&to='.$date)
            ->assertOk()
            ->assertJsonPath('data.alertRule.canManage', true);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/site/quality-alert-rules', [
            'command_id' => 'owner-pm-site-quality-rule-001', 'expected_business_version' => 0,
            'critical_severity_labels' => ['major'], 'alert_above_count' => 2,
        ])->assertCreated()->assertJsonPath('data.settings.businessVersion', 1);
    }

    public function test_resident_engineer_can_raise_an_independent_manual_ncr_with_exact_evidence_and_idempotency(): void
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000010';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000010', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($residentUser);
        Storage::fake('local');
        $manualEvidence = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/ncr/81000000-0000-0000-0000-000000000010?discipline=Structural', ['file' => UploadedFile::fake()->create('ncr-evidence.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-evidence-001'])->assertCreated()->json('data.file_version_id');
        $deadlineAt = now()->addMinute()->format('Y-m-d\TH:i:sP');
        $body = ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'discipline' => 'Structural', 'location' => 'Grid B-4, Level 2', 'description' => 'Observed concrete honeycombing.', 'severity' => 'major', 'correctiveAction' => 'Submit a repair method and complete the patch repair.', 'deadlineAt' => $deadlineAt, 'evidenceFileVersionIds' => [$manualEvidence]];

        $response = $this->postJson('/api/v1/site/ncrs', $body, ['Idempotency-Key' => 'manual-ncr-raise-001']);
        $response->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.origin', 'manual')->assertJsonPath('data.recordRef.recordType', 'ncr');
        self::assertSame(1, DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->count());
        self::assertSame(Carbon::parse($deadlineAt)->toISOString(), Carbon::parse((string) DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->value('deadline_at'))->toISOString());
        self::assertSame(0, DB::table('site_ncrs')->count(), 'A manual NCR must not be represented as a Grade D NCR.');
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.raise')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.ncr')->count());

        $this->postJson('/api/v1/site/ncrs', $body, ['Idempotency-Key' => 'manual-ncr-raise-001'])->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(1, DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->count());
        self::assertSame(1, DB::table('site_manual_ncr_commands')->where('command_id', 'manual-ncr-raise-001')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.raise')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.ncr')->count());
        $changed = $body;
        $changed['severity'] = 'critical';
        $this->postJson('/api/v1/site/ncrs', $changed, ['Idempotency-Key' => 'manual-ncr-raise-001'])->assertStatus(409);
        self::assertSame(1, DB::table('site_manual_ncrs')->count());

        $contractorManagerUser = User::factory()->create();
        $contractorManagerId = '74000000-0000-0000-0000-000000000013';
        CustomerAccount::query()->create(['id' => $contractorManagerId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Site Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $contractorManagerId, 'user_id' => $contractorManagerUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000013', 'customer_account_id' => $contractorManagerId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ncr.respond', 'site.ncr.read'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $contractorManagerId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertNotFound();
        Passport::actingAs($contractorManagerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertOk()->assertJsonPath('data.items.0.state', 'open')->assertJsonPath('data.items.0.severity', 'major')->assertJsonPath('data.items.0.responsibleCompanyId', self::CONTRACTOR_COMPANY_ID)->assertJsonPath('data.items.0.deadlineAt', Carbon::parse($deadlineAt)->toISOString())->assertJsonMissingPath('data.items.0.storageLocation');
        $ownerUser = User::factory()->create();
        $ownerAccountId = '74000000-0000-0000-0000-000000000020';
        CustomerAccount::query()->create(['id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Project Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $ownerAccountId, 'user_id' => $ownerUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000020', 'customer_account_id' => $ownerAccountId, 'company_id' => self::OWNER_COMPANY_ID, 'role_id' => 'owner-project-manager', 'permission_ids' => ['site.ncr.read'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $ownerAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($ownerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.ref.recordId', '81000000-0000-0000-0000-000000000010')
            ->assertJsonPath('data.items.0.state', 'open')
            ->assertJsonPath('data.items.0.severity', 'major')
            ->assertJsonPath('data.items.0.ageHours', 0)
            ->assertJsonPath('data.items.0.deadlineAt', Carbon::parse($deadlineAt)->toISOString())
            ->assertJsonPath('data.items.0.responsibleCompanyId', self::CONTRACTOR_COMPANY_ID);
        foreach (['owner-project-manager', 'owner-administrator', 'owner-ceo'] as $ownerRole) {
            DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000020')->update(['role_id' => $ownerRole]);
            $ownerNcrList = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertOk();
            $ownerNcrList->assertJsonCount(1, 'data.items')
                ->assertJsonPath('data.items.0.ref.recordId', '81000000-0000-0000-0000-000000000010');
            $ownerEvidenceDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/ncr/'.$manualEvidence);
            $ownerEvidenceDownload->assertOk();
        }
        Passport::actingAs($contractorManagerUser);
        $responseId = '81000000-0000-0000-0000-000000000014';
        $responseFileId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/response/'.$responseId, ['file' => UploadedFile::fake()->create('repair-evidence.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-response-evidence-001'])->assertCreated()->json('data.file_version_id');
        $responsePayload = ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $responseId, 'businessVersion' => 1], 'actionTaken' => 'Completed the specified repair.', 'completedAt' => now()->subMinute()->format('Y-m-d\TH:i:sP'), 'evidenceFileVersionIds' => [$responseFileId]];
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:respond', [...$responsePayload, 'actionTaken' => ''], ['Idempotency-Key' => 'manual-ncr-response-missing-action', 'If-Match' => '"1"'])->assertStatus(400);
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:respond', [...$responsePayload, 'evidenceFileVersionIds' => []], ['Idempotency-Key' => 'manual-ncr-response-missing-evidence', 'If-Match' => '"1"'])->assertStatus(400);
        self::assertSame(0, DB::table('site_manual_ncr_responses')->where('ncr_id', '81000000-0000-0000-0000-000000000010')->count());
        Carbon::setTestNow(Carbon::parse($deadlineAt));
        try {
            $responsePayload['completedAt'] = Carbon::parse($deadlineAt)->format('Y-m-d\TH:i:sP');
            $response = $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:respond', $responsePayload, ['Idempotency-Key' => 'manual-ncr-response-001', 'If-Match' => '"1"']);
        } finally {
            Carbon::setTestNow();
        }
        $response
            ->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.late', false)->assertJsonPath('data.responseRef.recordType', 'ncr-response');
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', $residentId)->where('category', 'approved')->where('required_permission_id', 'site.ncr.raise')->where('requires_execution_appointment', true)->count());
        $responseNotification = DB::table('site_notifications')->where('source_record_id', $responseId)->first();
        self::assertNotNull($responseNotification);
        self::assertSame('site.manual-ncr-response', $responseNotification->source_record_type);
        self::assertSame(1, (int) $responseNotification->source_business_version);
        self::assertContains($responseNotification->id, array_column(app(ListSiteNotifications::class)->list($residentUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $responseNotification->id)->update(['source_business_version' => 2]);
        self::assertNotContains($responseNotification->id, array_column(app(ListSiteNotifications::class)->list($residentUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $responseNotification->id)->update(['source_business_version' => 1]);
        $responseRecord = DB::table('site_manual_ncr_responses')->where('id', $responseId)->first();
        $responseEvidenceRef = json_decode((string) $responseRecord->evidence_refs, true, 512, JSON_THROW_ON_ERROR)[0];
        self::assertSame($responseFileId, $responseEvidenceRef['fileVersionId']);
        self::assertSame('site-ncr-response', $responseEvidenceRef['owningBusinessVersion']['recordType']);
        self::assertSame($responseId, $responseEvidenceRef['owningBusinessVersion']['recordId']);
        self::assertSame(1, $responseEvidenceRef['owningBusinessVersion']['businessVersion']);
        self::assertNotNull(app(FileVersionRepository::class)->findOriginalVersionForOwner($responseFileId, self::PROJECT_ID, self::CONTRACTOR_COMPANY_ID, 'site-ncr-response', $responseId, 1, self::CONTRACT_ID));
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/response/'.$responseFileId)->assertOk();
        self::assertSame(1, DB::table('site_manual_ncr_responses')->where('ncr_id', '81000000-0000-0000-0000-000000000010')->count());
        self::assertSame('open', DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->value('state'));

        $consultantEngineerUser = $this->executionEngineerUser;
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000003')->update(['permission_ids' => ['site.rfi.receive', 'site.ncr.close', 'site.ncr.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open', 'closed']]]);
        $firstDecisionId = '81000000-0000-0000-0000-000000000016';
        Passport::actingAs($consultantEngineerUser);
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:review', ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => $firstDecisionId, 'businessVersion' => 1], 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $responseId, 'businessVersion' => 1], 'decision' => 'further-instructions', 'reason' => 'Repair evidence needs more detail.', 'furtherInstructions' => 'Add a close-up photo and the material batch record.', 'evidenceFileVersionIds' => []], ['Idempotency-Key' => 'manual-ncr-instructions-001', 'If-Match' => '"2"'])
            ->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.acceptedQuantityRef', null);
        self::assertNotContains($responseNotification->id, array_column(app(ListSiteNotifications::class)->list($residentUser, self::CONTRACT_ID)['items'], 'id'));
        $manualDecisionNotice = DB::table('site_notifications')->where('source_record_type', 'site.manual-ncr-decision')->where('source_record_id', $firstDecisionId)->first();
        self::assertNotNull($manualDecisionNotice);
        self::assertSame($contractorManagerId, $manualDecisionNotice->recipient_customer_account_id);
        self::assertSame('returned', $manualDecisionNotice->category);
        self::assertSame('manual-ncr-response-reviewed', $manualDecisionNotice->system_notice_code);
        self::assertContains($manualDecisionNotice->id, array_column(app(ListSiteNotifications::class)->list($contractorManagerUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $manualDecisionNotice->id)->update(['source_business_version' => 2]);
        self::assertNotContains($manualDecisionNotice->id, array_column(app(ListSiteNotifications::class)->list($contractorManagerUser, self::CONTRACT_ID)['items'], 'id'));
        DB::table('site_notifications')->where('id', $manualDecisionNotice->id)->update(['source_business_version' => 1]);

        $secondResponseId = '81000000-0000-0000-0000-000000000017';
        $secondResponseFileId = '81000000-0000-0000-0000-000000000018';
        Passport::actingAs($contractorManagerUser);
        $secondResponseFileId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/response/'.$secondResponseId, ['file' => UploadedFile::fake()->create('repair-followup.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-response-evidence-002'])->assertCreated()->json('data.file_version_id');
        Carbon::setTestNow(now()->addMinutes(2));
        try {
            $lateResponse = $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:respond', ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 3], 'contractId' => self::CONTRACT_ID, 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2], 'actionTaken' => 'Added requested photo and material record.', 'completedAt' => now()->subMinute()->format('Y-m-d\TH:i:sP'), 'evidenceFileVersionIds' => [$secondResponseFileId]], ['Idempotency-Key' => 'manual-ncr-response-002', 'If-Match' => '"3"']);
        } finally {
            Carbon::setTestNow();
        }
        $lateResponse->assertCreated()->assertJsonPath('data.state', 'open')->assertJsonPath('data.late', true);
        self::assertNotContains($manualDecisionNotice->id, array_column(app(ListSiteNotifications::class)->list($contractorManagerUser, self::CONTRACT_ID)['items'], 'id'));

        $finalDecisionId = '81000000-0000-0000-0000-000000000019';
        $finalDecisionFileId = '81000000-0000-0000-0000-000000000020';
        Passport::actingAs($consultantEngineerUser);
        $finalDecisionFileId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/decision/'.$finalDecisionId, ['file' => UploadedFile::fake()->create('consultant-closure.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-decision-evidence-001'])->assertCreated()->json('data.file_version_id');
        $closePayload = ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000010', 'businessVersion' => 4], 'contractId' => self::CONTRACT_ID, 'decisionRef' => ['recordType' => 'ncr-decision', 'recordId' => $finalDecisionId, 'businessVersion' => 1], 'responseRef' => ['recordType' => 'ncr-response', 'recordId' => $secondResponseId, 'businessVersion' => 2], 'decision' => 'closed', 'reason' => 'Corrective action verified on site.', 'furtherInstructions' => null, 'evidenceFileVersionIds' => [$finalDecisionFileId]];
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000013')->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open', 'closed']]]);
        $this->seedPaymentEligibleGradeAQuantity();
        $eligibleQuantitiesBeforeClosure = app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1);
        self::assertCount(1, $eligibleQuantitiesBeforeClosure, 'The baseline must contain an already-eligible Site quantity.');
        self::assertSame('A', $eligibleQuantitiesBeforeClosure[0]->grade);
        self::assertSame('5.000000000', $eligibleQuantitiesBeforeClosure[0]->acceptedQuantity);
        $staleResponseClosePayload = $closePayload;
        $staleResponseClosePayload['responseRef'] = ['recordType' => 'ncr-response', 'recordId' => $responseId, 'businessVersion' => 1];
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:review', $staleResponseClosePayload, ['Idempotency-Key' => 'manual-ncr-close-stale-response', 'If-Match' => '"4"'])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertDatabaseHas('site_manual_ncrs', ['id' => '81000000-0000-0000-0000-000000000010', 'state' => 'open', 'business_version' => 4]);
        $this->assertDatabaseCount('site_manual_ncr_decisions', 1);
        $this->assertDatabaseMissing('site_manual_ncr_decisions', ['id' => $finalDecisionId]);
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:review', [...$closePayload, 'evidenceFileVersionIds' => []], ['Idempotency-Key' => 'manual-ncr-close-missing-evidence', 'If-Match' => '"4"'])
            ->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->assertDatabaseHas('site_manual_ncrs', ['id' => '81000000-0000-0000-0000-000000000010', 'state' => 'open', 'business_version' => 4]);
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:review', [...$closePayload, 'reason' => '   '], ['Idempotency-Key' => 'manual-ncr-close-blank-reason', 'If-Match' => '"4"'])->assertStatus(400);
        self::assertSame(0, DB::table('site_manual_ncr_decisions')->where('ncr_id', '81000000-0000-0000-0000-000000000010')->where('decision', 'closed')->count());
        $this->postJson('/api/v1/site/ncrs/81000000-0000-0000-0000-000000000010/commands:review', $closePayload, ['Idempotency-Key' => 'manual-ncr-close-001', 'If-Match' => '"4"'])
            ->assertCreated()->assertJsonPath('data.state', 'closed')->assertJsonPath('data.acceptedQuantityRef', null);
        $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000010/evidence/decision/'.$finalDecisionFileId)->assertOk();
        self::assertSame('closed', DB::table('site_manual_ncrs')->where('id', '81000000-0000-0000-0000-000000000010')->value('state'));
        $closureNotice = DB::table('site_notifications')->where('source_record_type', 'site.manual-ncr-decision')->where('source_record_id', $finalDecisionId)->first();
        self::assertNotNull($closureNotice);
        self::assertSame('approved', $closureNotice->category);
        self::assertContains($closureNotice->id, array_column(app(ListSiteNotifications::class)->list($contractorManagerUser, self::CONTRACT_ID)['items'], 'id'));
        $eligibleQuantitiesAfterClosure = app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1);
        self::assertEquals($eligibleQuantitiesBeforeClosure, $eligibleQuantitiesAfterClosure, 'NCR closure alone must leave the full authoritative Payment eligibility projection unchanged.');
        Passport::actingAs($residentUser);
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $residentUser->getAuthIdentifier())
            ->andReturn($residentId, $residentId, null);
        $this->postJson('/api/v1/site/ncrs', $body, ['Idempotency-Key' => 'manual-ncr-raise-001'])->assertForbidden();
        self::assertSame(1, DB::table('site_manual_ncrs')->count());
        self::assertSame(1, DB::table('site_manual_ncr_commands')->where('command_id', 'manual-ncr-raise-001')->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.raise')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_type', 'site.ncr')->count());

        foreach ([
            [
                'table' => 'site_manual_ncr_responses',
                'id' => $secondResponseId,
                'update' => fn () => DB::table('site_manual_ncr_responses')->where('id', $secondResponseId)->update(['action_taken' => 'Replacement Contractor response is prohibited.']),
                'delete' => fn () => DB::table('site_manual_ncr_responses')->where('id', $secondResponseId)->delete(),
            ],
            [
                'table' => 'site_manual_ncr_decisions',
                'id' => $finalDecisionId,
                'update' => fn () => DB::table('site_manual_ncr_decisions')->where('id', $finalDecisionId)->update(['reason' => 'Replacement Consultant reason is prohibited.']),
                'delete' => fn () => DB::table('site_manual_ncr_decisions')->where('id', $finalDecisionId)->delete(),
            ],
        ] as $historyRecord) {
            foreach (['update', 'delete'] as $mutationType) {
                try {
                    $historyRecord[$mutationType]();
                    self::fail('Manual NCR response and decision history must reject mutation and deletion.');
                } catch (QueryException $exception) {
                    // Database immutability triggers preserve the exact response and decision versions.
                    self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
                }
            }
            self::assertSame(1, DB::table($historyRecord['table'])->where('id', $historyRecord['id'])->count());
        }
    }

    public function test_scoped_ncr_list_paginates_authorised_rows_after_unauthorised_candidates_without_leaking_them(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000080', 'customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'company_id' => self::CONTRACTOR_COMPANY_ID, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ncr.read'],
            'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        $now = now();
        for ($index = 1; $index <= 151; $index++) {
            $discipline = $index <= 100 ? 'Electrical' : 'Structural';
            $issuedAt = $index <= 100 ? $now->copy()->subSeconds($index) : $now->copy()->subSeconds(101);
            DB::table('site_manual_ncrs')->insert([
                'id' => sprintf('81000000-0000-0001-0000-%012d', $index), 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
                'contract_business_version' => 1, 'discipline' => $discipline, 'location' => 'Grid '.$index,
                'description' => $discipline.' pagination fixture '.$index, 'severity' => 'major', 'required_corrective_action' => 'Synthetic repair.',
                'deadline_at' => $now->copy()->addDay(), 'evidence_refs' => '[]', 'origin' => 'manual', 'state' => 'open',
                'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
                'issued_at' => $issuedAt, 'business_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
        }

        Passport::actingAs($this->contractorUser);
        $first = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertOk()
            ->assertJsonCount(50, 'data.items')
            ->assertJsonPath('data.items.0.discipline', 'Structural')
            ->assertJsonPath('data.items.0.ref.recordId', '81000000-0000-0001-0000-000000000101')
            ->assertJsonPath('data.items.49.ref.recordId', '81000000-0000-0001-0000-000000000150')
            ->assertJsonMissing(['discipline' => 'Electrical']);
        $cursor = $first->json('data.nextCursor');
        self::assertIsString($cursor);
        self::assertNotSame('', $cursor);
        self::assertStringNotContainsString('81000000-0000-0001-0000-000000000101', $cursor);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs?cursor='.urlencode($cursor))->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.discipline', 'Structural')
            ->assertJsonPath('data.items.0.ref.recordId', '81000000-0000-0001-0000-000000000151')
            ->assertJsonPath('data.nextCursor', null);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs?cursor=not-a-valid-cursor')->assertBadRequest();

        $tamperedCursor = ($cursor[0] === 'a' ? 'b' : 'a').substr($cursor, 1);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs?cursor='.urlencode($tamperedCursor))->assertBadRequest();

        $otherUser = User::factory()->create();
        $otherAccountId = '74000000-0000-0000-0000-000000000081';
        CustomerAccount::query()->create(['id' => $otherAccountId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic second Contractor reader', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $otherAccountId, 'user_id' => $otherUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000081', 'customer_account_id' => $otherAccountId,
            'company_id' => self::CONTRACTOR_COMPANY_ID, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ncr.read'],
            'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $otherAccountId, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        Passport::actingAs($otherUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs?cursor='.urlencode($cursor))->assertBadRequest();
    }

    public function test_an_empty_ncr_list_is_only_given_to_people_who_may_read_ncrs_on_the_contract(): void
    {
        $url = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs';
        $grant = static fn (string $id, string $accountId, string $companyId, string $discipline, string $state): ScopedAccessGrant => ScopedAccessGrant::query()->create([
            'id' => $id, 'customer_account_id' => $accountId,
            'company_id' => $companyId, 'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ncr.read'],
            'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => [$discipline], 'recordStates' => [$state]],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        $readerGrant = $grant('80000000-0000-0000-0000-000000000082', self::CONTRACTOR_ACCOUNT_ID, self::CONTRACTOR_COMPANY_ID, 'Structural', 'closed');

        $outsiderCompanyId = '73000000-0000-0000-0000-000000000083';
        $outsiderAccountId = '74000000-0000-0000-0000-000000000083';
        $outsider = User::factory()->create();
        Company::query()->create(['id' => $outsiderCompanyId, 'label' => 'Synthetic outsider Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $outsiderAccountId, 'company_id' => $outsiderCompanyId, 'label' => 'Synthetic outsider', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $outsiderAccountId, 'user_id' => $outsider->id]);

        // The answers are the same before and after the contract has its first NCR.
        foreach ([false, true] as $hasNcr) {
            if ($hasNcr) {
                DB::table('site_manual_ncrs')->insert([
                    'id' => '81000000-0000-0002-0000-000000000001', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
                    'contract_business_version' => 1, 'discipline' => 'Electrical', 'location' => 'Grid A-1',
                    'description' => 'Synthetic NCR neither account may read.', 'severity' => 'major', 'required_corrective_action' => 'Synthetic repair.',
                    'deadline_at' => now()->addDay(), 'evidence_refs' => '[]', 'origin' => 'manual', 'state' => 'open',
                    'issued_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
                    'issued_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            Passport::actingAs($outsider);
            $this->getJson($url)->assertNotFound()->assertJsonPath('error.code', 'NOT_FOUND')->assertJsonMissingPath('data');
            Passport::actingAs($this->contractorUser);
            $this->getJson($url)->assertOk()->assertJsonCount(0, 'data.items')->assertJsonPath('data.nextCursor', null);
        }

        $readerGrant->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson($url)->assertNotFound();
    }

    public function test_ncr_deadline_change_rechecks_login_identity_before_loading_or_mutating_the_source(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000055', 'customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['site.ncr.deadline.change'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'grant_version' => 1,
            'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        $ncrId = '81000000-0000-0000-0000-000000000055';
        DB::table('site_manual_ncrs')->insert([
            'id' => $ncrId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'discipline' => 'Structural', 'location' => 'Grid D-2',
            'description' => 'Synthetic deadline review source.', 'severity' => 'major',
            'required_corrective_action' => 'Submit the repair method.', 'deadline_at' => now()->addDay(),
            'evidence_refs' => json_encode([['fileVersionId' => 'synthetic-ncr-file-v1']], JSON_THROW_ON_ERROR),
            'origin' => 'manual', 'state' => 'open', 'issued_by_customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID,
            'issuer_company_id' => self::CONSULTANT_COMPANY_ID, 'issued_at' => now(), 'business_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);

        $outboxCount = DB::table('outbox_messages')->count();
        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $this->executionEngineerUser->getAuthIdentifier())
            ->andReturn(self::EXECUTION_ENGINEER_ACCOUNT_ID, self::EXECUTION_ENGINEER_ACCOUNT_ID, null);
        Passport::actingAs($this->executionEngineerUser);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/commands:change-deadline', [
            'target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
            'revisionRef' => ['recordType' => 'ncr-deadline-revision', 'recordId' => '81000000-0000-0000-0000-000000000056', 'businessVersion' => 2],
            'deadlineAt' => now()->addDays(2)->format('Y-m-d\\TH:i:sP'), 'reason' => 'Synthetic schedule change.',
        ], ['Idempotency-Key' => 'manual-ncr-deadline-identity-055', 'If-Match' => '"1"'])->assertForbidden();

        self::assertSame(1, DB::table('site_manual_ncrs')->where('id', $ncrId)->where('business_version', 1)->count());
        self::assertSame(0, DB::table('site_manual_ncr_deadline_revisions')->where('ncr_id', $ncrId)->count());
        self::assertSame(0, DB::table('site_manual_ncr_commands')->where('command_id', 'manual-ncr-deadline-identity-055')->count());
        self::assertSame(0, DB::table('site_audits')->where('record_id', $ncrId)->where('action', 'site.ncr.deadline.change')->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->count());
    }

    public function test_manual_ncr_deadline_retry_returns_its_exact_historical_revision_after_a_later_change(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000057', 'customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer',
            'permission_ids' => ['site.ncr.deadline.change'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'grant_version' => 1,
            'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);
        $ncrId = '81000000-0000-0000-0000-000000000057';
        DB::table('site_manual_ncrs')->insert([
            'id' => $ncrId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'discipline' => 'Structural', 'location' => 'Grid D-3',
            'description' => 'Synthetic NCR for deadline history.', 'severity' => 'major',
            'required_corrective_action' => 'Submit the repair method.', 'deadline_at' => now()->addDay(),
            'evidence_refs' => json_encode([['fileVersionId' => 'synthetic-ncr-file-v1']], JSON_THROW_ON_ERROR),
            'origin' => 'manual', 'state' => 'open', 'issued_by_customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID,
            'issuer_company_id' => self::CONSULTANT_COMPANY_ID, 'issued_at' => now(), 'business_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        Passport::actingAs($this->executionEngineerUser);
        $endpoint = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/commands:change-deadline';
        $firstDeadline = now()->addDays(2)->format('Y-m-d\\TH:i:sP');
        $firstPayload = [
            'target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
            'revisionRef' => ['recordType' => 'ncr-deadline-revision', 'recordId' => '81000000-0000-0000-0000-000000000058', 'businessVersion' => 2],
            'deadlineAt' => $firstDeadline, 'reason' => 'First synthetic schedule decision.',
        ];
        $first = $this->postJson($endpoint, $firstPayload, ['Idempotency-Key' => 'ncr-deadline-history-first', 'If-Match' => '"1"'])
            ->assertCreated()->assertJsonPath('data.recordRef.businessVersion', 2);

        $secondDeadline = now()->addDays(3)->format('Y-m-d\\TH:i:sP');
        $this->postJson($endpoint, [
            'target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 2],
            'revisionRef' => ['recordType' => 'ncr-deadline-revision', 'recordId' => '81000000-0000-0000-0000-000000000059', 'businessVersion' => 3],
            'deadlineAt' => $secondDeadline, 'reason' => 'Second synthetic schedule decision.',
        ], ['Idempotency-Key' => 'ncr-deadline-history-second', 'If-Match' => '"2"'])->assertCreated();

        $this->postJson($endpoint, $firstPayload, ['Idempotency-Key' => 'ncr-deadline-history-first', 'If-Match' => '"1"'])
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result')
            ->assertJsonPath('data.deadlineRevisionRef.recordId', '81000000-0000-0000-0000-000000000058')
            ->assertJsonPath('data.revisedDeadlineAt', Carbon::parse($firstDeadline)->utc()->toISOString());

        self::assertSame($first->json('data.deadlineRevisionRef.recordId'), '81000000-0000-0000-0000-000000000058');
        self::assertSame(3, (int) DB::table('site_manual_ncrs')->where('id', $ncrId)->value('business_version'));
        self::assertSame(2, DB::table('site_manual_ncr_deadline_revisions')->where('ncr_id', $ncrId)->count());
        self::assertSame(2, DB::table('site_manual_ncr_commands')->whereIn('command_id', ['ncr-deadline-history-first', 'ncr-deadline-history-second'])->count());
        self::assertSame(2, DB::table('site_audits')->where('action', 'site.ncr.deadline.change')->count());
        self::assertSame(2, DB::table('outbox_messages')->where('aggregate_type', 'site.ncr')->where('aggregate_id', $ncrId)->count());
    }

    public function test_rival_contractor_cannot_download_an_awarded_contractors_pinned_inspection_evidence(): void
    {
        $inspectionId = '81000000-0000-0000-0000-000000000121';
        $workItemId = '81000000-0000-0000-0000-000000000122';
        $fileVersionId = '81000000-0000-0000-0000-000000000123';
        $rivalCompanyId = '73000000-0000-0000-0000-000000000121';
        $rivalAccountId = '74000000-0000-0000-0000-000000000121';
        $rivalUser = User::factory()->create();
        $evidenceBytes = 'synthetic awarded-contractor inspection photo';
        $objectVersionId = 'site-inspection-rival-object-v1';

        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Rival Contractor Site Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000121', 'customer_account_id' => $rivalAccountId, 'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager', 'permission_ids' => ['site.ir.dispute'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['submitted']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        DB::table('contract_work_items')->insert([
            'id' => $workItemId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'source_file_version_id' => '76000000-0000-0000-0000-000000000001', 'source_locator' => 'BOQ/1',
            'item_code' => 'SYN-INSPECTION-1', 'description' => 'Synthetic inspection work item', 'discipline' => 'Structural',
            'unit' => 'item', 'location' => 'Grid A1', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_inspection_requests')->insert([
            'id' => $inspectionId, 'predecessor_inspection_request_id' => null, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'handover_id' => '79000000-0000-0000-0000-000000000004',
            'handover_revision_id' => '79000000-0000-0000-0000-000000000005', 'handover_business_version' => 1,
            'contract_work_item_id' => $workItemId, 'site_contractor_drawing_id' => '77000000-0000-0000-0000-000000000001',
            'drawing_business_version' => 1, 'location_grid' => 'Grid A1', 'activity' => 'Synthetic inspection',
            'discipline' => 'Structural', 'inspection_type' => 'standard', 'state' => 'submitted',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_at' => now(), 'due_at' => now()->addHour(),
            'evidence_refs' => json_encode([[
                'fileVersionId' => $fileVersionId,
                'scope' => ['projectId' => self::PROJECT_ID, 'companyId' => self::CONTRACTOR_COMPANY_ID, 'contractId' => self::CONTRACT_ID],
                'owningBusinessVersion' => ['recordType' => 'inspection-request', 'recordId' => $inspectionId, 'businessVersion' => 1],
            ]], JSON_THROW_ON_ERROR),
            'linked_rfi_answer_id' => null, 'linked_rfi_answer_business_version' => null, 'grade_d_ncr_id' => null,
            'inspection_number' => 1, 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => 'site-inspection-file:'.$fileVersionId, 'file_version_id' => $fileVersionId,
            'file_id' => '81000000-0000-0000-0000-000000000124', 'filename' => 'awarded-inspection-photo.jpg',
            'media_type' => 'image/jpeg', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID,
            'uploader_company_id' => self::CONTRACTOR_COMPANY_ID, 'server_recorded_at' => now(),
            'object_version_id' => $objectVersionId, 'checksum_sha256' => hash('sha256', $evidenceBytes),
            'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONTRACTOR_COMPANY_ID,
            'scope_contract_id' => self::CONTRACT_ID, 'scope_tender_id' => null,
            'owning_record_type' => 'inspection-request', 'owning_record_id' => $inspectionId,
            'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null,
            'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
        ]);
        Storage::fake('local');
        Storage::disk('local')->put('controlled-evidence/originals/'.$objectVersionId, $evidenceBytes);

        Passport::actingAs($rivalUser);
        $response = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/inspections/'.$inspectionId.'/evidence/'.$fileVersionId);

        $response->assertNotFound()
            ->assertJsonPath('error.code', 'INSPECTION_EVIDENCE_NOT_FOUND')
            ->assertJsonMissingPath('data')
            ->assertJsonMissingPath('error.file_version_id')
            ->assertJsonMissingPath('error.filename')
            ->assertJsonMissingPath('error.object_version_id')
            ->assertJsonMissingPath('error.storage_locator')
            ->assertDontSee($evidenceBytes, false)
            ->assertDontSee($fileVersionId, false)
            ->assertDontSee('awarded-inspection-photo.jpg', false)
            ->assertDontSee($objectVersionId, false)
            ->assertDontSee('controlled-evidence/originals', false);
        self::assertNull($response->headers->get('Content-Disposition'));
        self::assertNull($response->headers->get('Content-Length'));
        $this->assertDatabaseMissing('site_audits', ['record_id' => $inspectionId, 'action' => 'site.ir.evidence.download.started']);
        $this->assertDatabaseMissing('site_audits', ['record_id' => $inspectionId, 'action' => 'site.ir.evidence.download.completed']);
    }

    public function test_manual_ncr_evidence_download_requires_exact_record_membership_and_current_read_grant(): void
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000030';
        $ncrId = '81000000-0000-0000-0000-000000000030';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000030', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise', 'site.ncr.read'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($residentUser);
        Storage::fake('local');
        $bytes = 'private manual NCR observation evidence';
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$ncrId.'?discipline=Structural', ['file' => UploadedFile::fake()->createWithContent('observation.jpg', $bytes)], ['Idempotency-Key' => 'manual-ncr-download-evidence'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/site/ncrs', ['target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'discipline' => 'Structural', 'location' => 'Grid C-2', 'description' => 'Observed cracking.', 'severity' => 'critical', 'correctiveAction' => 'Repair the affected section.', 'deadlineAt' => now()->addDay()->format('Y-m-d\\TH:i:sP'), 'evidenceFileVersionIds' => [$fileVersionId]], ['Idempotency-Key' => 'manual-ncr-download-raise'])->assertCreated();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertOk()->assertJsonPath('data.items.0.evidence.0.kind', 'ncr')->assertJsonPath('data.items.0.evidence.0.fileVersionId', $fileVersionId);

        $download = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$fileVersionId);
        $download->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($bytes));
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($bytes, $download->streamedContent());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.started')->where('record_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.completed')->where('record_id', $ncrId)->count());

        $rivalCompanyId = '73000000-0000-0000-0000-000000000122';
        $rivalAccountId = '74000000-0000-0000-0000-000000000122';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Rival Contractor Site Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000122',
            'customer_account_id' => $rivalAccountId,
            'company_id' => $rivalCompanyId,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => ['site.ncr.read'],
            'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);

        Passport::actingAs($rivalUser);
        $rivalList = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')->assertNotFound();
        foreach ([$ncrId, $fileVersionId, $bytes] as $privateValue) {
            self::assertStringNotContainsString($privateValue, $rivalList->getContent());
        }
        $rivalDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$fileVersionId)->assertNotFound();
        self::assertNull($rivalDownload->headers->get('Content-Disposition'));
        self::assertNull($rivalDownload->headers->get('Content-Length'));
        foreach ([$ncrId, $fileVersionId, $bytes] as $privateValue) {
            self::assertStringNotContainsString($privateValue, $rivalDownload->getContent());
        }
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.started')->where('record_id', $ncrId)->count());
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.completed')->where('record_id', $ncrId)->count());

        $unscopedFileVersionId = '81000000-0000-0000-0000-000000000031';
        $unscopedNcrId = '81000000-0000-0000-0000-000000000032';
        $stored = DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->first();
        self::assertNotNull($stored);
        DB::table('controlled_file_versions')->insert([
            'id' => 'manual-ncr-unscoped-evidence', 'file_version_id' => $unscopedFileVersionId, 'file_id' => '81000000-0000-0000-0000-000000000033',
            'filename' => $stored->filename, 'media_type' => $stored->media_type, 'uploader_actor_id' => $residentId, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(), 'object_version_id' => $stored->object_version_id, 'checksum_sha256' => $stored->checksum_sha256, 'project_id' => self::PROJECT_ID,
            'scope_company_id' => self::CONSULTANT_COMPANY_ID, 'scope_contract_id' => null, 'scope_tender_id' => null,
            'owning_record_type' => 'site-ncr', 'owning_record_id' => $unscopedNcrId, 'owning_business_version' => 1,
            'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
        ]);
        DB::table('site_manual_ncrs')->insert([
            'id' => $unscopedNcrId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'discipline' => 'Structural', 'location' => 'Grid C-3', 'description' => 'Synthetic source for scope denial.', 'severity' => 'major',
            'required_corrective_action' => 'Do not disclose an unscoped file.', 'deadline_at' => now()->addDay(),
            'evidence_refs' => json_encode([['fileVersionId' => $unscopedFileVersionId, 'owningBusinessVersion' => ['recordType' => 'site-ncr', 'recordId' => $unscopedNcrId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR),
            'origin' => 'manual', 'state' => 'open', 'issued_by_customer_account_id' => $residentId, 'issuer_company_id' => self::CONSULTANT_COMPANY_ID,
            'issued_at' => now(), 'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        Passport::actingAs($residentUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs')
            ->assertOk()
            ->assertJsonMissing(['fileVersionId' => $unscopedFileVersionId]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$unscopedNcrId.'/evidence/ncr/'.$unscopedFileVersionId)->assertNotFound();

        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$fileVersionId)->assertNotFound();
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/79000000-0000-0000-0000-000000000002')->assertNotFound();
        self::assertSame(1, DB::table('site_audits')->where('action', 'site.ncr.evidence.download.started')->where('record_id', $ncrId)->count());
    }

    public function test_manual_ncr_evidence_with_an_unstatable_private_stream_returns_unavailable_without_audit(): void
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000039';
        $ncrId = '81000000-0000-0000-0000-000000000039';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000039', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise', 'site.ncr.read'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($residentUser);
        Storage::fake('local');
        $bytes = 'synthetic unstatable manual NCR evidence';
        $fileVersionId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$ncrId.'?discipline=Structural', [
            'file' => UploadedFile::fake()->createWithContent('unstatable-ncr-evidence.jpg', $bytes),
        ], ['Idempotency-Key' => 'manual-ncr-unstatable-upload-039'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/site/ncrs', ['target' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'discipline' => 'Structural', 'location' => 'Grid C-9', 'description' => 'Synthetic unstatable stream fixture.', 'severity' => 'critical', 'correctiveAction' => 'Repair the affected section.', 'deadlineAt' => now()->addDay()->format('Y-m-d\\TH:i:sP'), 'evidenceFileVersionIds' => [$fileVersionId]], ['Idempotency-Key' => 'manual-ncr-unstatable-raise-039'])
            ->assertCreated();

        if (! in_array('unstatable-manual-site-ncr-evidence', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-manual-site-ncr-evidence', UnstatableManualSiteNcrEvidenceStream::class);
        }
        UnstatableManualSiteNcrEvidenceStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-manual-site-ncr-evidence://ncr', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/'.$ncrId.'/evidence/ncr/'.$fileVersionId);

        $response->assertStatus(503)->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee($bytes, false)
            ->assertDontSee('unstatable-ncr-evidence.jpg', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableManualSiteNcrEvidenceStream::$closeCount);
        self::assertSame(0, DB::table('site_audits')->where('record_id', $ncrId)->whereIn('action', [
            'site.ncr.evidence.download.started',
            'site.ncr.evidence.download.completed',
        ])->count());
    }

    public function test_manual_ncr_rejects_nonexact_evidence_inactive_grant_and_bad_wire_fields(): void
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000012';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000012', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        Passport::actingAs($residentUser);
        Storage::fake('local');
        $evidenceId = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncrs/81000000-0000-0000-0000-000000000012/evidence/ncr/81000000-0000-0000-0000-000000000012?discipline=Structural', ['file' => UploadedFile::fake()->create('ncr-evidence.jpg', 8, 'image/jpeg')], ['Idempotency-Key' => 'manual-ncr-negative-evidence'])->assertCreated()->json('data.file_version_id');
        $body = ['target' => ['recordType' => 'ncr', 'recordId' => '81000000-0000-0000-0000-000000000012', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'discipline' => 'Structural', 'location' => 'Grid B-4', 'description' => 'Observed defect.', 'severity' => 'major', 'correctiveAction' => 'Repair.', 'deadlineAt' => now()->addDays(3)->format('Y-m-d\TH:i:sP'), 'evidenceFileVersionIds' => [$evidenceId]];

        $wrongEvidence = $body;
        $wrongEvidence['evidenceFileVersionIds'] = ['79000000-0000-0000-0000-000000000002'];
        $this->postJson('/api/v1/site/ncrs', $wrongEvidence, ['Idempotency-Key' => 'manual-ncr-wrong-evidence'])->assertStatus(409);
        $badWire = $body;
        $badWire['issuerCompanyId'] = self::CONSULTANT_COMPANY_ID;
        $this->postJson('/api/v1/site/ncrs', $badWire, ['Idempotency-Key' => 'manual-ncr-client-authority'])->assertStatus(400);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000012')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->postJson('/api/v1/site/ncrs', $body, ['Idempotency-Key' => 'manual-ncr-revoked-grant'])->assertForbidden();
        self::assertSame(0, DB::table('site_manual_ncrs')->count());
    }

    public function test_contractor_rfi_options_expose_only_current_approved_drawings_without_file_authority(): void
    {
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', '77000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.items.0.businessVersion', 1)
            ->assertJsonPath('data.items.0.discipline', 'Structural')
            ->assertJsonMissingPath('data.items.0.fileVersionId')
            ->assertJsonMissingPath('data.items.0.storageLocation');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Mechanical'], 'recordStates' => ['submitted']]]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')->assertOk()->assertJsonCount(0, 'data.items');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-options')->assertNotFound();
    }

    public function test_contractor_cannot_submit_an_rfi_before_site_handover_unlocks_the_contract(): void
    {
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['site_activation' => 'Locked']);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000099', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Premature Site question', 'question' => 'This must not enter Site before handover.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-before-handover', 'If-Match' => '"1"'])->assertNotFound();
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000099')->count());
    }

    public function test_contractor_rfi_submit_requires_the_exact_completed_three_party_handover(): void
    {
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => null]);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000098', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Missing handover', 'question' => 'Site must remain locked without the current signed handover.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-missing-handover', 'If-Match' => '"1"'])->assertNotFound();
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000098')->count());
    }

    public function test_contractor_rfi_submission_denies_a_superseded_design_drawing_source(): void
    {
        DB::table('design_drawing_revisions')->where('id', '84000000-0000-0000-0000-000000000003')->update(['status' => 'superseded']);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000097', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Superseded source', 'question' => 'Do not accept a stale Design revision.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-superseded-design-source', 'If-Match' => '"1"'])->assertStatus(409);
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000097')->count());
    }

    public function test_contractor_rfi_submission_honors_the_grants_discipline_restriction(): void
    {
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Mechanical'], 'recordStates' => ['submitted']]]);
        $this->postJson('/api/v1/site/rfis', [
            'target' => ['recordType' => 'site-rfi', 'recordId' => '81000000-0000-0000-0000-000000000096', 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Wrong discipline', 'question' => 'A Mechanical grant must not authorize Structural questions.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ], ['Idempotency-Key' => 'site-rfi-wrong-discipline', 'If-Match' => '"1"'])->assertForbidden();
        self::assertSame(0, DB::table('site_rfis')->where('id', '81000000-0000-0000-0000-000000000096')->count());
    }

    /** Spec 351: off by default, and nothing reaches the model. */
    public function test_rfi_and_ncr_assistants_are_off_by_default_and_send_nothing(): void
    {
        $fake = $this->fakeIssueAssistant(configured: false);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-assistant')
            ->assertOk()->assertJsonPath('data.available', false)->assertJsonPath('data.remainingThisMonth', 0);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-assistant/drafts', ['message' => 'Beam clash at B2'], ['Accept' => 'application/json'])
            ->assertNotFound()->assertJsonPath('error.code', 'ASSISTANT_DISABLED');
        self::assertSame([], $fake->calls);
        self::assertSame(0, DB::table('site_assistant_uses')->count());
    }

    /** Spec 351: the RFI assistant is for the RFI submitter only and the NCR assistant for the appointed resident engineer only. */
    public function test_rfi_and_ncr_assistants_follow_the_forms_own_people(): void
    {
        $fake = $this->fakeIssueAssistant();
        // The contractor site engineer may submit RFIs but not raise NCRs.
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-assistant')->assertOk()->assertJsonPath('data.available', true);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncr-assistant')
            ->assertNotFound()->assertJsonPath('error.code', 'NCR_ASSISTANT_NOT_FOUND');
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncr-assistant/drafts', ['message' => 'Honeycombing'], ['Accept' => 'application/json'])
            ->assertNotFound();

        // The consultant's document controller may do neither.
        Passport::actingAs($this->documentControllerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-assistant')
            ->assertNotFound()->assertJsonPath('error.code', 'RFI_ASSISTANT_NOT_FOUND');
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncr-assistant')->assertNotFound();

        // The resident engineer may raise NCRs, but only while the consultant's execution appointment is active.
        $residentUser = $this->residentEngineerForAssistant();
        Passport::actingAs($residentUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncr-assistant')->assertOk()->assertJsonPath('data.available', true);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-assistant')->assertNotFound();
        DB::table('execution_appointments')->update(['effective_until' => now()->subMinute()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncr-assistant')->assertNotFound();
        self::assertSame([], $fake->calls);
    }

    /** Spec 351: the drawing comes only from the RFI form's own list; nothing is submitted. */
    public function test_rfi_assistant_drafts_from_the_forms_own_drawings_and_records_use(): void
    {
        config(['services.site_assistant.monthly_drafts_per_company' => 5]);
        $fake = $this->fakeIssueAssistant(output: [
            'reply' => 'Filled in. Which level is it?',
            'rfi' => ['drawingId' => '77000000-0000-0000-0000-000000000001', 'subject' => "  Column C4:\n starter bar clash ", 'question' => "Starter bars clash with the beam.\nPlease confirm the lap."],
            'observations' => ['The bars may be bent.'],
        ]);

        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-assistant/drafts', [
            'message' => 'العمود C4 الأشاير بتخبط في الكمرة',
            'current' => json_encode(['drawingId' => '77000000-0000-0000-0000-000000000001', 'subject' => '', 'question' => '']),
            'locale' => 'ar',
            'photo' => UploadedFile::fake()->image('clash.jpg', 40, 40),
        ], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.draft.drawingId', '77000000-0000-0000-0000-000000000001')
            ->assertJsonPath('data.draft.subject', 'Column C4: starter bar clash')
            ->assertJsonPath('data.draft.question', "Starter bars clash with the beam.\nPlease confirm the lap.")
            ->assertJsonPath('data.observations.0', 'The bars may be bent.')
            ->assertJsonPath('data.remainingThisMonth', 4);

        [$system, $messages] = $fake->calls[0];
        self::assertStringContainsString('S-100', $system);
        $last = $messages[array_key_last($messages)];
        self::assertSame('image', $last['content'][0]['type']);
        self::assertStringContainsString('The RFI form as it stands now', $last['content'][1]['text']);
        self::assertSame(1, DB::table('site_assistant_uses')->where('purpose', 'rfi')->where('company_id', self::CONTRACTOR_COMPANY_ID)->count());
        self::assertSame(0, DB::table('site_rfis')->count(), 'The assistant never submits.');

        // A drawing that is not in the form's list is dropped rather than trusted.
        $fake->output = ['reply' => 'Done', 'rfi' => ['drawingId' => '77000000-0000-0000-0000-000000000099', 'subject' => '', 'question' => 'Q'], 'observations' => []];
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-assistant/drafts', ['message' => 'Use the other drawing'], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('data.draft.drawingId', null)->assertJsonPath('data.draft.subject', null);
    }

    /** Spec 351: only the engineer's own disciplines, a fixed severity, and a deadline only when one was said. */
    public function test_ncr_assistant_keeps_to_the_engineers_disciplines_and_never_guesses_a_deadline(): void
    {
        Passport::actingAs($this->residentEngineerForAssistant());
        $deadline = Carbon::now('Africa/Cairo')->addDays(3)->setTime(17, 0)->format('Y-m-d\TH:i');
        $fake = $this->fakeIssueAssistant(output: [
            'reply' => 'Filled in.',
            'ncr' => ['discipline' => 'Structural', 'severity' => 'major', 'location' => 'Level 2, column C4', 'description' => 'Honeycombing at the column base.',
                'correctiveAction' => 'Submit a repair method.', 'deadline' => $deadline],
            'observations' => ['Exposed rebar may be visible.'],
        ]);

        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncr-assistant/drafts', ['message' => 'Honeycombing at C4, fix within 3 days'], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.draft.discipline', 'Structural')
            ->assertJsonPath('data.draft.severity', 'major')
            ->assertJsonPath('data.draft.location', 'Level 2, column C4')
            ->assertJsonPath('data.draft.deadline', $deadline)
            ->assertJsonPath('data.observations', []);
        self::assertStringContainsString('one of Structural.', $fake->calls[0][0], 'Only the disciplines the engineer may raise NCRs for are offered.');
        self::assertSame(1, DB::table('site_assistant_uses')->where('purpose', 'ncr')->where('company_id', self::CONSULTANT_COMPANY_ID)->count());
        self::assertSame(0, DB::table('site_manual_ncrs')->count(), 'The assistant never raises.');

        // A discipline the engineer may not raise, a past or badly written deadline, and a long severity are not trusted.
        $fake->output = ['reply' => 'Done', 'ncr' => ['discipline' => 'Electrical', 'severity' => 'Very serious problem here that needs work', 'location' => '',
            'description' => '', 'correctiveAction' => '', 'deadline' => '2020-01-01T17:00'], 'observations' => []];
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/ncr-assistant/drafts', ['message' => 'Cable tray'], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.draft.discipline', null)
            ->assertJsonPath('data.draft.severity', 'Very serious problem here that n')
            ->assertJsonPath('data.draft.deadline', null);
    }

    /** Spec 352: early warnings come only from the person's own lists; the AI only words them, never with money. */
    public function test_digest_warns_about_an_unanswered_rfi_in_plain_words_from_the_persons_own_registers(): void
    {
        $ownerUser = $this->ownerManagerForAssistant();
        $ownerId = '74000000-0000-0000-0000-000000000061';
        foreach (['81000000-0000-0000-0000-000000000071' => 9, '81000000-0000-0000-0000-000000000072' => 3] as $rfiId => $daysAgo) {
            DB::table('site_rfis')->insert([
                'id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
                'subject' => $daysAgo === 9 ? 'Beam depth at B3' : 'Recent question', 'question' => 'PRIVATE QUESTION TEXT',
                'drawing_refs' => json_encode([], JSON_THROW_ON_ERROR), 'attachment_refs' => json_encode([], JSON_THROW_ON_ERROR),
                'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
                'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now()->subDays($daysAgo),
                'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $warnings = app(DigestWarnings::class);
        $now = CarbonImmutable::now();

        $signals = $warnings->find($ownerUser, self::PROJECT_ID, $now);
        self::assertSame(['rfi-unanswered'], array_column($signals, 'code'));
        self::assertSame([['subject' => 'Beam depth at B3', 'daysWaiting' => 9]], $signals[0]['examples']);
        self::assertSame([], $warnings->find(User::factory()->create(), self::PROJECT_ID, $now), 'Nobody gets warnings about records they cannot open.');

        // AI off: fixed wording, nothing recorded.
        $fake = $this->fakeIssueAssistant(configured: false);
        $lines = app(DigestWarnings::class)->words($ownerUser, self::PROJECT_ID, 'Synthetic RFI Project', $signals);
        self::assertSame('1 RFI has had no answer for more than 7 days: Beam depth at B3 (9 days waiting).', $lines[0]['en']);
        self::assertSame('fixed', $lines[0]['source']);
        self::assertSame([], $fake->calls);

        // AI on: its sentence is used, given only titles and counts, and counted against the person's company.
        config(['services.site_assistant.monthly_drafts_per_company' => 5]);
        $fake = $this->fakeIssueAssistant(output: ['warnings' => [['en' => 'The RFI on beam depth at B3 has waited 9 days for an answer.', 'ar' => 'طلب المعلومات عن عمق الكمرة عند B3 ينتظر الرد منذ ٩ أيام.']]]);
        $lines = app(DigestWarnings::class)->words($ownerUser, self::PROJECT_ID, 'Synthetic RFI Project', $signals);
        self::assertSame('The RFI on beam depth at B3 has waited 9 days for an answer.', $lines[0]['en']);
        self::assertSame('assistant', $lines[0]['source']);
        $sent = json_encode($fake->calls, JSON_UNESCAPED_UNICODE);
        self::assertStringContainsString('Beam depth at B3', $sent);
        self::assertStringNotContainsString('PRIVATE QUESTION TEXT', $sent);
        self::assertSame(1, DB::table('site_assistant_uses')->where('purpose', 'digest-warning')->where('company_id', self::OWNER_COMPANY_ID)->count());

        // A sentence that names money is dropped for the fixed wording.
        $fake->output = ['warnings' => [['en' => 'The delay may cost EGP 50,000.', 'ar' => 'قد يكلف التأخير ٥٠٬٠٠٠ جنيه.']]];
        $lines = app(DigestWarnings::class)->words($ownerUser, self::PROJECT_ID, 'Synthetic RFI Project', $signals);
        self::assertSame('fixed', $lines[0]['source']);

        // In the 08:00 e-mail: a digest with only warnings is still sent, and the count is kept.
        Mail::fake();
        DB::table('daily_digest_preferences')->insert(['customer_account_id' => $ownerId, 'enabled' => true, 'record_version' => 1, 'changed_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        $at = $now->setTimezone('Africa/Cairo')->setTime(9, 0);
        $fake->output = ['warnings' => [['en' => 'The RFI on beam depth at B3 has waited 9 days for an answer.', 'ar' => 'طلب المعلومات عن عمق الكمرة عند B3 ينتظر الرد منذ ٩ أيام.']]];
        app(DailyDigests::class)->sendDue($at);
        Mail::assertQueued(DailyDigestMail::class, static fn ($mail): bool => $mail->warnings[0]['source'] === 'assistant' && $mail->newItems === []);
        self::assertSame(1, (int) DB::table('daily_digest_deliveries')->where('customer_account_id', $ownerId)->value('warning_items'));
    }

    /** Spec 353: Ask your project is off by default and only for managers. */
    public function test_ask_your_project_is_off_by_default_and_only_for_managers(): void
    {
        $fake = $this->fakeIssueAssistant(configured: false);
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/ask')->assertNotFound()->assertJsonPath('error.code', 'PROJECT_ASSISTANT_NOT_FOUND');

        Passport::actingAs($this->ownerManagerForAssistant());
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID.'/ask')->assertOk()->assertJsonPath('data.available', false)
            ->assertJsonPath('data.roles', ['owner-project-manager']);
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/ask', ['question' => 'What is late?'])
            ->assertNotFound()->assertJsonPath('error.code', 'ASSISTANT_DISABLED');
        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/ask', ['question' => 'What is late?', 'action' => 'close all'])
            ->assertUnprocessable()->assertJsonPath('error.code', 'INVALID_REQUEST');
        self::assertSame([], $fake->calls);
        self::assertSame(0, DB::table('site_assistant_uses')->count());
    }

    /** Spec 353: answers come from the manager's own records, without money, and point only at records it was given. */
    public function test_ask_your_project_answers_from_the_managers_records_and_drops_unknown_sources(): void
    {
        config(['services.site_assistant.monthly_drafts_per_company' => 5]);
        Passport::actingAs($this->ownerManagerForAssistant());
        DB::table('site_rfis')->insert([
            'id' => '81000000-0000-0000-0000-000000000081', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'subject' => 'Beam depth at B3', 'question' => 'The beam is 60 cm but the ceiling is at 260.',
            'drawing_refs' => json_encode([], JSON_THROW_ON_ERROR), 'attachment_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now()->subDays(9),
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $fake = $this->fakeIssueAssistant(output: ['answer' => 'One RFI is still unanswered: RFI 1 on beam depth at B3, waiting 9 days.', 'sources' => ['RFI-1', 'NCR-99', 'RFI-1', 'made-up']]);

        $this->postJson('/api/v1/projects/'.self::PROJECT_ID.'/ask', [
            'question' => 'ايه اللي متأخر؟',
            'history' => [['role' => 'assistant', 'text' => 'Hello'], ['role' => 'person', 'text' => 'Any open RFIs?'], ['role' => 'assistant', 'text' => 'Let me check.']],
            'locale' => 'ar',
        ])->assertOk()
            ->assertJsonPath('data.answer', 'One RFI is still unanswered: RFI 1 on beam depth at B3, waiting 9 days.')
            ->assertJsonCount(1, 'data.sources')
            ->assertJsonPath('data.sources.0.kind', 'rfi')
            ->assertJsonPath('data.sources.0.id', '81000000-0000-0000-0000-000000000081')
            ->assertJsonPath('data.sources.0.contractId', self::CONTRACT_ID)
            ->assertJsonPath('data.sources.0.open', true)
            ->assertJsonPath('data.remainingThisMonth', 4);

        [$system, $messages] = $fake->calls[0];
        self::assertStringContainsString('Beam depth at B3', $system);
        self::assertStringContainsString('"key":"RFI-1"', $system);
        self::assertStringContainsString('read-only', $system);
        foreach (['amount', 'cash_flow', 'price', 'EGP'] as $money) {
            self::assertStringNotContainsString($money, mb_substr($system, (int) mb_strpos($system, '(JSON):')), 'No money fields reach the AI.');
        }
        self::assertSame('user', $messages[0]['role'], 'The conversation starts with the person.');
        self::assertSame('ايه اللي متأخر؟', $messages[array_key_last($messages)]['content']);
        self::assertSame(1, DB::table('site_assistant_uses')->where('purpose', 'ask-project')->where('company_id', self::OWNER_COMPANY_ID)->count());
        self::assertSame(1, DB::table('site_rfis')->count(), 'Asking never changes a record.');
    }

    /** Spec 356: the Home row lists nothing while the AI is off, and each person only the helpers they can open. */
    public function test_assistant_helpers_follow_each_helpers_own_access(): void
    {
        $this->fakeIssueAssistant(configured: false);
        $this->getJson('/api/v1/assistant/helpers')->assertOk()
            ->assertJsonPath('data.available', false)->assertJsonPath('data.remainingThisMonth', 0)->assertJsonPath('data.helpers', []);

        config(['services.site_assistant.monthly_drafts_per_company' => 5]);
        $fake = $this->fakeIssueAssistant();
        $keys = fn (array $data): array => array_column($data['helpers'], 'key');

        // The contractor site engineer: the RFI helper on their contract, never the NCR or Ask helpers.
        $engineer = $this->getJson('/api/v1/assistant/helpers')->assertOk()->assertJsonPath('data.available', true)
            ->assertJsonPath('data.remainingThisMonth', 5)->json('data');
        self::assertContains('rfi', $keys($engineer));
        self::assertNotContains('ncr', $keys($engineer));
        self::assertNotContains('ask', $keys($engineer));
        self::assertNotContains('boq-suggestions', $keys($engineer), 'A site engineer does not edit price build-ups.');
        $rfi = $engineer['helpers'][array_search('rfi', $keys($engineer), true)];
        self::assertSame(['projectId' => self::PROJECT_ID, 'contractId' => self::CONTRACT_ID, 'tenderId' => null], array_intersect_key($rfi['places'][0], array_flip(['projectId', 'contractId', 'tenderId'])));

        // The resident engineer: NCR by photo and Ask your project on the Site page (so with the contract).
        Passport::actingAs($this->residentEngineerForAssistant());
        $resident = $this->getJson('/api/v1/assistant/helpers')->assertOk()->json('data');
        self::assertContains('ncr', $keys($resident));
        self::assertNotContains('rfi', $keys($resident));
        $ask = $resident['helpers'][array_search('ask', $keys($resident), true)];
        self::assertSame(self::CONTRACT_ID, $ask['places'][0]['contractId']);

        // The owner's project manager: Ask your project on the project Overview (no contract), with the project's name.
        Passport::actingAs($this->ownerManagerForAssistant());
        $owner = $this->getJson('/api/v1/assistant/helpers')->assertOk()->json('data');
        self::assertSame(['ask'], $keys($owner));
        self::assertNull($owner['helpers'][0]['places'][0]['contractId']);
        self::assertSame(self::PROJECT_ID, $owner['helpers'][0]['places'][0]['projectId']);
        self::assertNotSame('', (string) $owner['helpers'][0]['places'][0]['projectLabel']);

        // The consultant's document controller: none.
        Passport::actingAs($this->documentControllerUser);
        $this->getJson('/api/v1/assistant/helpers')->assertOk()->assertJsonPath('data.helpers', []);

        self::assertSame([], $fake->calls, 'Listing helpers never calls the AI.');
        self::assertSame(0, DB::table('site_assistant_uses')->count(), 'Listing helpers uses none of the allowance.');
    }

    /** Spec 357: the agent plans only forms the person may fill, drafts each with that form's assistant, and sends nothing. */
    public function test_site_agent_plans_only_the_persons_own_forms_and_sends_nothing(): void
    {
        $this->fakeIssueAssistant(configured: false);
        $this->getJson('/api/v1/agent')->assertOk()->assertJsonPath('data.available', false)->assertJsonPath('data.contracts', []);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/agent/plans', ['request' => 'RFI about C4'], ['Accept' => 'application/json'])
            ->assertNotFound()->assertJsonPath('error.code', 'ASSISTANT_DISABLED');

        config(['services.site_assistant.monthly_drafts_per_company' => 5]);
        $fake = $this->fakeIssueAssistant();
        $place = $this->getJson('/api/v1/agent')->assertOk()->assertJsonPath('data.available', true)->json('data.contracts.0');
        self::assertSame(self::CONTRACT_ID, $place['contractId']);
        self::assertContains('rfi', $place['forms']);
        self::assertNotContains('ncr', $place['forms'], 'Only the resident engineer raises NCRs.');

        // The plan asks for an RFI, an NCR the engineer may not raise, a second RFI and a payment: only the first RFI stays.
        $fake->outputs = [
            ['reply' => 'I will prepare an RFI.', 'steps' => [
                ['form' => 'rfi', 'request' => 'Ask how to lap the starter bars at column C4.'],
                ['form' => 'ncr', 'request' => 'Honeycombing at C4.'],
                ['form' => 'rfi', 'request' => 'A second question.'],
                ['form' => 'payment', 'request' => 'Pay the contractor.'],
            ]],
            ['reply' => 'Filled in.', 'rfi' => ['drawingId' => '77000000-0000-0000-0000-000000000001', 'subject' => 'Starter bars at C4', 'question' => 'Please confirm the lap length.'], 'observations' => []],
        ];
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/agent/plans', ['request' => 'Ask the designer about the C4 starter bars and pay the contractor', 'locale' => 'en'], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.reply', 'I will prepare an RFI.')
            ->assertJsonCount(1, 'data.steps')
            ->assertJsonPath('data.steps.0.form', 'rfi')
            ->assertJsonPath('data.steps.0.status', 'ready')
            ->assertJsonPath('data.steps.0.draft.subject', 'Starter bars at C4')
            ->assertJsonPath('data.remainingThisMonth', 3);

        [$plannerPrompt] = $fake->calls[0];
        self::assertStringContainsString('- rfi:', $plannerPrompt);
        self::assertStringNotContainsString('- ncr:', $plannerPrompt, 'The planner is only offered the forms this person may fill.');
        self::assertStringContainsString('lap the starter bars', (string) json_encode($fake->calls[1][1]), "The RFI assistant drafts the agent's step.");
        self::assertSame(1, DB::table('site_assistant_uses')->where('purpose', 'agent-plan')->count());
        self::assertSame(0, DB::table('site_rfis')->count(), 'The agent never sends a form.');

        Passport::actingAs($this->documentControllerUser);
        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/agent/plans', ['request' => 'RFI about C4'], ['Accept' => 'application/json'])
            ->assertNotFound()->assertJsonPath('error.code', 'AGENT_NOT_FOUND');
    }

    private function ownerManagerForAssistant(): User
    {
        $ownerUser = User::factory()->create();
        $ownerId = '74000000-0000-0000-0000-000000000061';
        CustomerAccount::query()->create(['id' => $ownerId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $ownerId, 'user_id' => $ownerUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000061', 'customer_account_id' => $ownerId, 'company_id' => self::OWNER_COMPANY_ID, 'role_id' => 'owner-project-manager', 'permission_ids' => ['contract.read'], 'context' => [], 'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $ownerId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);

        return $ownerUser;
    }

    private function residentEngineerForAssistant(): User
    {
        $residentUser = User::factory()->create();
        $residentId = '74000000-0000-0000-0000-000000000051';
        CustomerAccount::query()->create(['id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'label' => 'Synthetic Resident Engineer', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $residentId, 'user_id' => $residentUser->id]);
        ScopedAccessGrant::query()->create(['id' => '80000000-0000-0000-0000-000000000051', 'customer_account_id' => $residentId, 'company_id' => self::CONSULTANT_COMPANY_ID, 'role_id' => 'execution-resident-engineer', 'permission_ids' => ['site.ncr.raise'], 'context' => [], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Structural'], 'recordStates' => ['open']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $residentId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);

        return $residentUser;
    }

    private function fakeIssueAssistant(bool $configured = true, ?array $output = null): object
    {
        $fake = new class($configured, $output) implements SiteAssistantModel
        {
            /** @var list<array{string,array<int,mixed>}> */
            public array $calls = [];

            /** @param array<string,mixed>|null $output */
            public function __construct(public bool $configured, public ?array $output) {}

            public function isConfigured(): bool
            {
                return $this->configured;
            }

            public function modelName(): string
            {
                return 'fake-model';
            }

            /** @var list<array<string,mixed>> answers given in turn before falling back to */
            public array $outputs = [];

            public function complete(string $system, array $messages, array $schema): array
            {
                $this->calls[] = [$system, $messages];
                if ($this->outputs !== []) {
                    return ['outcome' => 'answered', 'output' => array_shift($this->outputs), 'inputTokens' => 1000, 'outputTokens' => 120, 'cacheReadTokens' => 0];
                }

                return ['outcome' => 'answered', 'output' => $this->output ?? ['reply' => 'Which drawing?', 'rfi' => ['drawingId' => '', 'subject' => '', 'question' => ''], 'observations' => []],
                    'inputTokens' => 1000, 'outputTokens' => 120, 'cacheReadTokens' => 0];
            }
        };
        $this->app->instance(SiteAssistantModel::class, $fake);

        return $fake;
    }

    private function seedCompletedSiteHandover(): void
    {
        $ownerManagerId = '74000000-0000-0000-0000-000000000005';
        $contractorManagerId = '74000000-0000-0000-0000-000000000006';
        CustomerAccount::query()->create(['id' => $ownerManagerId, 'company_id' => self::OWNER_COMPANY_ID, 'label' => 'Synthetic Owner Project Manager', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $contractorManagerId, 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Synthetic Contractor Site Manager', 'status' => 'active', 'record_version' => 1]);
        $handoverId = '79000000-0000-0000-0000-000000000004';
        $revisionId = '79000000-0000-0000-0000-000000000005';
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => json_encode(['recordType' => 'site-handover', 'recordId' => $handoverId, 'businessVersion' => 1], JSON_THROW_ON_ERROR)]);
        DB::table('contract_site_handover_revisions')->insert([
            'id' => $revisionId, 'handover_id' => $handoverId, 'contract_id' => self::CONTRACT_ID, 'project_id' => self::PROJECT_ID, 'business_version' => 1, 'contract_business_version' => 1,
            'inspection_date' => now()->toDateString(), 'effective_date' => now()->toDateString(), 'site_conditions' => 'Synthetic', 'constraints' => 'None', 'observations' => 'Ready',
            'designated_owner_project_manager_id' => $ownerManagerId, 'designated_contractor_site_manager_id' => $contractorManagerId, 'created_by_customer_account_id' => $ownerManagerId,
            'attachment_evidence_refs' => json_encode([], JSON_THROW_ON_ERROR), 'command_id' => 'site-rfi-handover-create', 'command_fingerprint' => str_repeat('f', 64), 'created_at' => now(),
        ]);
        foreach ([[$ownerManagerId, self::OWNER_COMPANY_ID, 'owner-project-manager'], [self::CONTRACTOR_ACCOUNT_ID, self::CONTRACTOR_COMPANY_ID, 'contractor-site-manager'], [self::DOCUMENT_CONTROLLER_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-resident-engineer']] as $index => [$actorId, $companyId, $roleId]) {
            DB::table('contract_site_handover_signatures')->insert([
                'id' => sprintf('79000000-0000-0000-0000-%012d', 6 + $index), 'handover_revision_id' => $revisionId, 'handover_business_version' => 1,
                'actor_customer_account_id' => $actorId, 'company_id' => $companyId, 'role_id' => $roleId, 'recorded_at' => now(), 'command_id' => 'site-rfi-handover-sign-'.$index,
                'command_fingerprint' => str_repeat('a', 64), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    private function seedPaymentEligibleGradeAQuantity(): void
    {
        $workItemId = '81000000-0000-0000-0000-000000000121';
        $drawingId = '77000000-0000-0000-0000-000000000121';
        $drawingFileVersionId = '79000000-0000-0000-0000-000000000121';
        $inspectionId = '81000000-0000-0000-0000-000000000122';
        $photoFileVersionId = '79000000-0000-0000-0000-000000000122';
        $decisionId = '81000000-0000-0000-0000-000000000123';
        $quantityId = '81000000-0000-0000-0000-000000000124';
        $drawingEvidence = [
            'fileVersionId' => $drawingFileVersionId,
            'fileId' => '79000000-0000-0000-0000-000000000123',
            'objectVersionId' => 'site-payment-drawing-v1',
            'checksumSha256' => str_repeat('a', 64),
            'scope' => ['projectId' => self::PROJECT_ID, 'contractId' => self::CONTRACT_ID, 'companyId' => self::CONTRACTOR_COMPANY_ID],
            'owningBusinessVersion' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 1],
        ];
        $photoEvidence = [
            'fileVersionId' => $photoFileVersionId,
            'fileId' => '79000000-0000-0000-0000-000000000124',
            'objectVersionId' => 'site-payment-inspection-photo-v1',
            'checksumSha256' => str_repeat('b', 64),
            'scope' => ['projectId' => self::PROJECT_ID, 'contractId' => self::CONTRACT_ID, 'companyId' => self::CONSULTANT_COMPANY_ID],
            'owningBusinessVersion' => ['recordType' => 'inspection-evidence', 'recordId' => $inspectionId, 'businessVersion' => 1],
        ];

        DB::table('contract_work_items')->insert([
            'id' => $workItemId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'source_file_version_id' => '76000000-0000-0000-0000-000000000001', 'source_locator' => 'BOQ/payment-isolation',
            'item_code' => 'SYN-PAYMENT-ISOLATION', 'description' => 'Synthetic accepted quantity for NCR closure isolation.',
            'discipline' => 'Structural', 'unit' => 'm3', 'location' => 'Grid A5', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_contractor_drawings')->insert([
            'id' => $drawingId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'contractor_company_id' => self::CONTRACTOR_COMPANY_ID, 'design_drawing_id' => '84000000-0000-0000-0000-000000000001',
            'design_revision_id' => '84000000-0000-0000-0000-000000000003', 'design_revision_business_version' => 1,
            'design_file_version_id' => '85000000-0000-0000-0000-000000000001', 'file_version_id' => $drawingFileVersionId,
            'evidence_ref' => json_encode($drawingEvidence, JSON_THROW_ON_ERROR), 'discipline' => 'Structural', 'drawing_number' => 'S-PAYMENT-1',
            'title' => 'Synthetic payment isolation drawing', 'status' => 'approved-for-field',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'reviewed_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'review_reason' => 'Synthetic accepted quantity fixture.', 'submitted_at' => now(), 'reviewed_at' => now(),
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_inspection_requests')->insert([
            'id' => $inspectionId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'handover_id' => '79000000-0000-0000-0000-000000000004', 'handover_revision_id' => '79000000-0000-0000-0000-000000000005',
            'handover_business_version' => 1, 'contract_work_item_id' => $workItemId, 'site_contractor_drawing_id' => $drawingId,
            'drawing_business_version' => 1, 'location_grid' => 'Grid A5', 'activity' => 'Synthetic accepted payment quantity',
            'discipline' => 'Structural', 'inspection_type' => 'standard', 'state' => 'accepted',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_at' => now(), 'due_at' => now()->addHour(),
            'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_inspection_grade_ab_decisions')->insert([
            'id' => $decisionId, 'inspection_request_id' => $inspectionId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'contract_work_item_id' => $workItemId, 'site_contractor_drawing_id' => $drawingId,
            'drawing_business_version' => 1, 'inspected_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID, 'execution_appointment_id' => '82000000-0000-0000-0000-000000000001',
            'grade' => 'A', 'outcome_state' => 'accepted', 'reason' => null, 'condition_description' => null,
            'condition_responsible_company_id' => null, 'condition_status' => null,
            'inspection_photo_evidence_refs' => json_encode([$photoEvidence], JSON_THROW_ON_ERROR), 'inspected_at' => now(),
            'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_accepted_quantities')->insert([
            'id' => $quantityId, 'grade_ab_decision_id' => $decisionId, 'inspection_request_id' => $inspectionId,
            'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'contract_work_item_id' => $workItemId, 'source_file_version_id' => '76000000-0000-0000-0000-000000000001',
            'source_locator' => 'BOQ/payment-isolation', 'contracted_quantity' => '10.000000000', 'verified_quantity' => '5.000000000',
            'unit' => 'm3', 'accepted_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'accepted_at' => now(),
            'business_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ([[$drawingFileVersionId, $drawingEvidence, self::CONTRACTOR_COMPANY_ID, 'shop-drawing', $drawingId], [$photoFileVersionId, $photoEvidence, self::CONSULTANT_COMPANY_ID, 'inspection-evidence', $inspectionId]] as [$fileVersionId, $evidence, $uploaderCompanyId, $ownerType, $ownerId]) {
            DB::table('controlled_file_versions')->insert([
                'id' => 'site-payment-isolation:'.$fileVersionId, 'file_version_id' => $fileVersionId, 'file_id' => $evidence['fileId'],
                'filename' => $ownerType === 'shop-drawing' ? 'payment-isolation-drawing.pdf' : 'payment-isolation-inspection.jpg',
                'media_type' => $ownerType === 'shop-drawing' ? 'application/pdf' : 'image/jpeg',
                'uploader_actor_id' => $ownerType === 'shop-drawing' ? self::CONTRACTOR_ACCOUNT_ID : self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
                'uploader_company_id' => $uploaderCompanyId, 'server_recorded_at' => now(), 'object_version_id' => $evidence['objectVersionId'],
                'checksum_sha256' => $evidence['checksumSha256'], 'project_id' => self::PROJECT_ID, 'scope_company_id' => $uploaderCompanyId,
                'scope_contract_id' => self::CONTRACT_ID, 'scope_tender_id' => null, 'owning_record_type' => $ownerType,
                'owning_record_id' => $ownerId, 'owning_business_version' => 1, 'lifecycle' => 'original',
                'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'created_at' => now(),
            ]);
        }
    }

    public function test_contractor_submits_an_immutable_rfi_question_with_server_authorship_idempotency_audit_and_outbox(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000001';
        $payload = [
            'target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID,
            'subject' => 'Column reinforcement clarification', 'question' => 'Please clarify the lap splice detail at Grid A1.',
            'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [],
        ];

        $this->postJson('/api/v1/site/rfis', $payload, ['Idempotency-Key' => 'site-rfi-submit-01', 'If-Match' => '"1"'])
            ->assertCreated()
            ->assertJsonPath('data.state', 'submitted')
            ->assertJsonPath('data.record_ref.recordId', $rfiId);
        $this->postJson('/api/v1/site/rfis', $payload, ['Idempotency-Key' => 'site-rfi-submit-01', 'If-Match' => '"1"'])
            ->assertOk()
            ->assertJsonPath('data.outcome', 'historical-result');

        $otherRfiId = '81000000-0000-0000-0000-000000000099';
        DB::table('site_rfis')->insert([
            'id' => $otherRfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID,
            'contract_business_version' => 1, 'subject' => 'Synthetic unrelated RFI', 'question' => 'Separate immutable record.',
            'drawing_refs' => json_encode([], JSON_THROW_ON_ERROR), 'attachment_refs' => json_encode([], JSON_THROW_ON_ERROR),
            'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(),
            'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_rfi_commands')->where('command_id', 'site-rfi-submit-01')->update(['rfi_id' => $otherRfiId]);
        $this->postJson('/api/v1/site/rfis', $payload, ['Idempotency-Key' => 'site-rfi-submit-01', 'If-Match' => '"1"'])
            ->assertConflict()
            ->assertJsonPath('error.code', 'VERSION_CONFLICT');

        $this->mock(CustomerAccountLoginIdentityRepository::class)
            ->shouldReceive('findCustomerAccountIdForUser')
            ->times(3)
            ->with((int) $this->contractorUser->getAuthIdentifier())
            ->andReturn(self::CONTRACTOR_ACCOUNT_ID, self::CONTRACTOR_ACCOUNT_ID, null);
        $this->postJson('/api/v1/site/rfis', $payload, ['Idempotency-Key' => 'site-rfi-submit-01', 'If-Match' => '"1"'])->assertForbidden();
        self::assertSame(1, DB::table('site_rfis')->where('id', $rfiId)->count());
        self::assertSame(1, DB::table('site_rfi_commands')->where('command_id', 'site-rfi-submit-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $rfiId)->where('action', 'site.rfi.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $rfiId)->where('aggregate_type', 'site.rfi')->count());

        $rfi = DB::table('site_rfis')->where('id', $rfiId)->first();
        self::assertNotNull($rfi);
        self::assertSame('submitted', $rfi->state);
        self::assertSame(self::CONTRACTOR_ACCOUNT_ID, $rfi->submitted_by_customer_account_id);
        self::assertSame(self::CONTRACTOR_COMPANY_ID, $rfi->submitted_by_company_id);
        self::assertNotNull($rfi->submitted_at);
        self::assertSame(1, DB::table('site_rfi_commands')->where('command_id', 'site-rfi-submit-01')->count());
        self::assertSame(1, DB::table('site_audits')->where('record_id', $rfiId)->where('action', 'site.rfi.submit')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('aggregate_id', $rfiId)->where('aggregate_type', 'site.rfi')->count());

        $this->expectException(QueryException::class);
        DB::table('site_rfis')->where('id', $rfiId)->update(['question' => 'Replacement question is prohibited.']);
    }

    public function test_document_controller_routes_a_submitted_rfi_only_to_an_execution_appointed_engineer(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000002';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarification', 'question' => 'Question.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->documentControllerUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-01', 'If-Match' => '"1"'])
            ->assertCreated()->assertJsonPath('data.state', 'routed');
        $routeCount = DB::table('site_rfi_routes')->where('rfi_id', $rfiId)->count();
        $routeAuditCount = DB::table('site_audits')->where('record_id', $rfiId)->where('action', 'site.rfi.assign')->count();
        $routeOutboxCount = DB::table('outbox_messages')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->count();
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-01', 'If-Match' => '"1"'])
            ->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        self::assertSame(1, $routeCount);
        self::assertSame($routeCount, DB::table('site_rfi_routes')->where('rfi_id', $rfiId)->count());
        self::assertSame(1, DB::table('site_rfi_commands')->where('command_id', 'site-rfi-assign-01')->count());
        self::assertSame($routeAuditCount, DB::table('site_audits')->where('record_id', $rfiId)->where('action', 'site.rfi.assign')->count());
        self::assertSame($routeOutboxCount, DB::table('outbox_messages')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->count());
        DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000002')->update([
            'scope_kind' => 'company', 'scope_company_id' => self::OWNER_COMPANY_ID, 'scope_project_id' => null, 'scope_contract_id' => null,
        ]);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-01', 'If-Match' => '"1"'])
            ->assertNotFound();
        self::assertSame('routed', DB::table('site_rfis')->where('id', $rfiId)->value('state'));
        self::assertSame(self::EXECUTION_ENGINEER_ACCOUNT_ID, DB::table('site_rfi_routes')->where('rfi_id', $rfiId)->value('assigned_to_customer_account_id'));
        self::assertSame(1, DB::table('site_audits')->where('record_id', $rfiId)->where('action', 'site.rfi.assign')->count());
        $notification = DB::table('site_notifications')->where('recipient_customer_account_id', self::EXECUTION_ENGINEER_ACCOUNT_ID)->first();
        self::assertNotNull($notification);
        self::assertSame('assigned', $notification->category);
        self::assertSame('Clarification', $notification->title);
        self::assertSame('site.rfi', $notification->source_record_type);
        self::assertSame($rfiId, $notification->source_record_id);
        self::assertSame(2, (int) $notification->source_business_version);

        $workflowEventId = DB::table('outbox_messages')->where('event_type', 'workflow.transition.committed')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->value('event_id');
        $notificationIntent = DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->first();
        self::assertIsString($workflowEventId);
        self::assertNotNull($notificationIntent);
        $intent = json_decode((string) $notificationIntent->payload, true, 512, JSON_THROW_ON_ERROR)['in_app_notification'];
        self::assertSame($workflowEventId, $intent['source_event_key']);
        self::assertSame(self::EXECUTION_ENGINEER_ACCOUNT_ID, $intent['recipient_account_id']);
        self::assertSame(self::PROJECT_ID, $intent['project_id']);
        self::assertSame(self::CONTRACT_ID, $intent['contract_id']);
        self::assertSame(1, $intent['contract_business_version']);
        self::assertSame(['record_type' => 'site.rfi', 'record_id' => $rfiId, 'business_version' => 2], $intent['source']);
        self::assertSame('site.rfi.receive', $intent['required_permission_id']);
        self::assertTrue($intent['requires_execution_appointment']);
        self::assertNull($intent['discipline']);
        self::assertSame('routed', $intent['record_state']);
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_id', $rfiId)->count());

        self::assertSame(hash('sha256', implode('|', [$workflowEventId, self::EXECUTION_ENGINEER_ACCOUNT_ID])), $notification->dedupe_key);
        app(RecordSiteNotification::class)->record(
            $intent['source_event_key'], $intent['recipient_account_id'], $intent['project_id'], $intent['contract_id'],
            $intent['category'], $intent['title'], $intent['target_path'].'#replayed-with-different-path', $intent['required_permission_id'],
            $intent['requires_execution_appointment'], $intent['discipline'], now(), $intent['source'],
        );
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::EXECUTION_ENGINEER_ACCOUNT_ID)->where('source_record_id', $rfiId)->count());
        self::assertSame($notification->target_path, DB::table('site_notifications')->where('id', $notification->id)->value('target_path'));

        Passport::actingAs($this->executionEngineerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()->assertJsonPath('data.unreadCount', 1)->assertJsonPath('data.items.0.id', $notification->id);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications?category=assigned')
            ->assertOk()->assertJsonPath('data.items.0.id', $notification->id);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications?category=not-a-category')->assertNotFound();
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications/'.$notification->id.'/commands:read', [])
            ->assertOk();
        self::assertNotNull(DB::table('site_notifications')->where('id', $notification->id)->value('read_at'));

        DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000003')->update(['role_id' => 'consultant-document-controller']);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.unreadCount', 0);
        DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000003')->update(['role_id' => 'execution-site-engineer']);

        DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000003')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')->assertNotFound();

        DB::table('scoped_access_grants')->where('id', '80000000-0000-0000-0000-000000000003')->update(['status' => 'active', 'revoked_at' => null]);
        DB::table('execution_appointments')->where('id', '82000000-0000-0000-0000-000000000001')->update(['effective_until' => now()->subSecond()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()->assertJsonPath('data.unreadCount', 0)->assertJsonCount(0, 'data.items');
    }

    public function test_source_bound_notification_fails_closed_when_its_rfi_version_is_stale(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000097';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Stale source', 'question' => 'A source-bound notice cannot outlive its exact RFI version.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->documentControllerUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-stale-notification-source', 'If-Match' => '"1"'])
            ->assertCreated()->assertJsonPath('data.state', 'routed');
        $notification = DB::table('site_notifications')->where('recipient_customer_account_id', self::EXECUTION_ENGINEER_ACCOUNT_ID)->where('contract_id', self::CONTRACT_ID)->first();
        self::assertNotNull($notification);
        DB::table('site_notifications')->where('id', $notification->id)->update([
            'source_record_type' => 'site.rfi',
            'source_record_id' => $rfiId,
            'source_business_version' => 2,
        ]);

        Passport::actingAs($this->executionEngineerUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $notification->id)
            ->assertJsonMissingPath('data.items.0.sourceRecordType')
            ->assertJsonMissingPath('data.items.0.sourceRecordId')
            ->assertJsonMissingPath('data.items.0.sourceBusinessVersion');

        DB::table('site_notifications')->where('id', $notification->id)->update(['source_business_version' => 1]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.unreadCount', 0);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications/'.$notification->id.'/commands:read', [])
            ->assertNotFound()
            ->assertJsonPath('error.code', 'SITE_NOTIFICATION_NOT_FOUND');
        $stored = DB::table('site_notifications')->where('id', $notification->id)->first();
        self::assertNotNull($stored);
        self::assertNull($stored->read_at);
        self::assertSame(1, (int) $stored->source_business_version);
    }

    public function test_site_notification_read_denies_contract_scoped_grant_without_recipient_account_binding(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000003';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Recipient binding', 'question' => 'Only the addressed account may mark this notification read.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->documentControllerUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-recipient-binding', 'If-Match' => '"1"'])
            ->assertCreated()->assertJsonPath('data.state', 'routed');
        $notification = DB::table('site_notifications')->where('recipient_customer_account_id', self::EXECUTION_ENGINEER_ACCOUNT_ID)->where('contract_id', self::CONTRACT_ID)->first();
        self::assertNotNull($notification);
        self::assertNull($notification->read_at);

        $rivalCompanyId = '73000000-0000-0000-0000-000000000098';
        $rivalAccountId = '74000000-0000-0000-0000-000000000098';
        $rivalUser = User::factory()->create();
        Company::query()->create(['id' => $rivalCompanyId, 'label' => 'Synthetic Rival Consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'label' => 'Synthetic Rival Site Reader', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $rivalAccountId, 'user_id' => $rivalUser->id]);
        $this->seedCompanyOperationalSubscription($rivalCompanyId, $rivalAccountId);
        DB::table('execution_appointments')->insert(['id' => '82000000-0000-0000-0000-000000000098', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'company_id' => $rivalCompanyId, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000098', 'customer_account_id' => $rivalAccountId, 'company_id' => $rivalCompanyId, 'role_id' => 'execution-site-engineer', 'permission_ids' => ['site.rfi.receive'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['routed']], 'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null, 'scope_contract_id' => self::CONTRACT_ID,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $rivalAccountId, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        // Guards against authorization that accepts a contract-scoped grant but ignores recipient-account binding.
        Passport::actingAs($rivalUser);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.unreadCount', 0);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications/'.$notification->id.'/commands:read', [])
            ->assertNotFound()
            ->assertJsonPath('error.code', 'SITE_NOTIFICATION_NOT_FOUND');
        $targetNotification = DB::table('site_notifications')->where('id', $notification->id)->first();
        self::assertNotNull($targetNotification);
        self::assertNull($targetNotification->read_at);
        self::assertEquals($notification, $targetNotification);

        DB::table('site_notifications')->where('id', $notification->id)->update(['recipient_customer_account_id' => $rivalAccountId]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/notifications')
            ->assertOk()
            ->assertJsonPath('data.items', [])
            ->assertJsonPath('data.unreadCount', 0);

        $intentOutbox = DB::table('outbox_messages')
            ->where('aggregate_type', 'site.rfi')
            ->where('aggregate_id', $rfiId)
            ->where('event_type', 'communications.in-app.requested')
            ->first();
        self::assertNotNull($intentOutbox);
        $intentPayload = json_decode((string) $intentOutbox->payload, true, 512, JSON_THROW_ON_ERROR);
        $intentPayload['in_app_notification']['recipient_account_id'] = $rivalAccountId;
        app(MaterializeInAppNotification::class)->consume(new WorkflowOutboxMessagePublished(
            (string) $intentOutbox->event_id,
            (string) $intentOutbox->event_type,
            (int) $intentOutbox->schema_version,
            (string) $intentOutbox->aggregate_type,
            (string) $intentOutbox->aggregate_id,
            $intentOutbox->scope_company_id,
            $intentOutbox->scope_project_id,
            $intentPayload,
            now()->toISOString(),
            0,
        ));
        self::assertDatabaseHas('in_app_notification_delivery_attempts', [
            'event_id' => $intentOutbox->event_id,
            'recipient_customer_account_id' => $rivalAccountId,
            'outcome' => 'suppressed',
            'failure_code' => 'current-authority-unavailable',
        ]);
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', $rivalAccountId)->count());
    }

    public function test_document_controller_cannot_route_after_the_current_handover_is_removed(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000020';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Handover gate', 'question' => 'Must remain blocked.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => null]);
        Passport::actingAs($this->documentControllerUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:assign', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'assignedCustomerAccountId' => self::EXECUTION_ENGINEER_ACCOUNT_ID], ['Idempotency-Key' => 'site-rfi-assign-no-handover', 'If-Match' => '"1"'])->assertNotFound();
    }

    public function test_design_consultant_cannot_answer_after_the_current_handover_is_removed(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000021';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Handover gate', 'question' => 'Must remain blocked.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('contracts')->where('id', self::CONTRACT_ID)->update(['required_handover_ref' => null]);
        Passport::actingAs($this->designUser);
        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000021', 'businessVersion' => 1], 'answer' => 'Use the approved current revision.', 'requiresReinspection' => false, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-no-handover', 'If-Match' => '"2"'])->assertNotFound();
    }

    public function test_document_controller_can_list_submitted_questions_and_only_current_eligible_assignees(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000019';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarify reinforcement', 'question' => 'Confirm bar spacing.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->documentControllerUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-routing-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $rfiId)
            ->assertJsonPath('data.items.0.subject', 'Clarify reinforcement')
            ->assertJsonPath('data.assignableAccounts.0.id', self::EXECUTION_ENGINEER_ACCOUNT_ID)
            ->assertJsonMissingPath('data.items.0.storageLocation');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000003')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-routing-options')->assertOk()->assertJsonCount(0, 'data.assignableAccounts');
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000002')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-routing-options')->assertNotFound();
    }

    public function test_contractor_question_attachment_is_an_exact_immutable_rfi_pin(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000003';
        $upload = $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/question-attachments', ['file' => UploadedFile::fake()->create('clarification.pdf', 8, 'application/pdf')], ['Idempotency-Key' => 'site-rfi-attachment-01'])->assertCreated();
        $attachmentId = $upload->json('data.file_version_id');
        self::assertIsString($attachmentId);
        $this->postJson('/api/v1/site/rfis', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 1], 'contractId' => self::CONTRACT_ID, 'subject' => 'Attachment pin', 'question' => 'Use the attached marked-up drawing.', 'drawingRefs' => [['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], 'attachmentFileVersionIds' => [$attachmentId]], ['Idempotency-Key' => 'site-rfi-submit-attachment-01', 'If-Match' => '"1"'])->assertCreated();
        $stored = json_decode((string) DB::table('site_rfis')->where('id', $rfiId)->value('attachment_refs'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame($attachmentId, $stored[0]['fileVersionId']);
        self::assertSame('site-rfi-question', $stored[0]['owningBusinessVersion']['recordType']);
    }

    public function test_exact_appointed_design_consultant_issues_an_immutable_answer_against_current_revision(): void
    {
        $this->seedPaymentEligibleGradeAQuantity();
        $completedInspectionId = '81000000-0000-0000-0000-000000000122';
        $answerId = '86000000-0000-0000-0000-000000000001';
        $originalInspection = DB::table('site_inspection_requests')->where('id', $completedInspectionId)->first();
        self::assertNotNull($originalInspection);
        self::assertSame('accepted', $originalInspection->state);
        $paymentProjectionBefore = app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1);
        self::assertCount(1, $paymentProjectionBefore);
        self::assertSame('5.000000000', $paymentProjectionBefore[0]->acceptedQuantity);

        $rfiId = '81000000-0000-0000-0000-000000000004';
        $answerText = 'Use the approved revision A detail.';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarification', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted', 'routed', 'answered']]]);
        Passport::actingAs($this->designUser);
        $answerResponse = $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => $answerId, 'businessVersion' => 1], 'answer' => $answerText, 'requiresReinspection' => true, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-01', 'If-Match' => '"2"'])
            ->assertCreated()
            ->assertJsonPath('data.state', 'answered')
            ->assertJsonPath('data.answerRef.recordId', $answerId)
            ->assertJsonPath('data.answerRef.businessVersion', 1);
        self::assertEquals($originalInspection, DB::table('site_inspection_requests')->where('id', $completedInspectionId)->first());
        self::assertEquals($paymentProjectionBefore, app(SiteAcceptedQuantityForPaymentReader::class)->listAcceptedQuantities(self::CONTRACT_ID, 1));
        self::assertSame(0, DB::table('site_inspection_requests')->where('linked_rfi_answer_id', $answerId)->count(), 'Issuing an answer must not create or complete its required follow-up inspection.');
        $answerCommandCount = DB::table('site_rfi_commands')->where('command_id', 'site-rfi-answer-01')->count();
        $answerAuditCount = DB::table('site_audits')->where('action', 'site.rfi.answer')->where('record_id', '86000000-0000-0000-0000-000000000001')->count();
        $answerOutboxCount = DB::table('outbox_messages')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->count();
        $answerReplay = $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => $answerId, 'businessVersion' => 1], 'answer' => $answerText, 'requiresReinspection' => true, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-01', 'If-Match' => '"2"'])->assertOk()->assertJsonPath('data.outcome', 'historical-result');
        self::assertTrue(Json::sameValue($answerResponse->json('data.record_ref'), $answerReplay->json('data.record_ref')));
        self::assertTrue(Json::sameValue($answerResponse->json('data.answerRef'), $answerReplay->json('data.answerRef')));
        self::assertSame(1, $answerCommandCount);
        self::assertSame($answerCommandCount, DB::table('site_rfi_commands')->where('command_id', 'site-rfi-answer-01')->count());
        self::assertSame($answerAuditCount, DB::table('site_audits')->where('action', 'site.rfi.answer')->where('record_id', '86000000-0000-0000-0000-000000000001')->count());
        self::assertSame($answerOutboxCount, DB::table('outbox_messages')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->count());
        self::assertSame(self::DESIGN_ACCOUNT_ID, DB::table('site_rfi_answers')->where('rfi_id', $rfiId)->value('responded_by_customer_account_id'));
        self::assertTrue((bool) DB::table('site_rfi_answers')->where('rfi_id', $rfiId)->value('requires_reinspection'));
        $answer = DB::table('site_rfi_answers')->where('rfi_id', $rfiId)->first();
        self::assertNotNull($answer);
        self::assertSame(1, (int) $answer->business_version);
        foreach ([
            fn () => DB::table('site_rfi_answers')->where('id', $answer->id)->update(['answer' => 'Replacement answer is prohibited.']),
            fn () => DB::table('site_rfi_answers')->where('id', $answer->id)->delete(),
        ] as $mutation) {
            try {
                $mutation();
                self::fail('Issued Site RFI answers must reject mutation and deletion.');
            } catch (QueryException) {
                // The database immutability trigger preserves the issued answer version.
            }
        }
        self::assertDatabaseHas('site_rfi_answers', ['id' => $answer->id, 'business_version' => 1]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['permission_ids' => ['site.rfi.respond', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['answered']]]);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()
            ->assertJsonPath('data.answer.requiresReinspection', true);
        $notification = DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT_ID)->where('category', 'approved')->where('required_permission_id', 'site.rfi.read')->first();
        self::assertNotNull($notification);
        self::assertSame(self::PROJECT_ID, $notification->project_id);
        self::assertSame(self::CONTRACT_ID, $notification->contract_id);
        self::assertSame('/dashboard/site?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID.'#site-rfi-'.$rfiId, $notification->target_path);
        self::assertSame('site.rfi', $notification->source_record_type);
        self::assertSame($rfiId, $notification->source_record_id);
        self::assertSame(3, (int) $notification->source_business_version);

        $workflowEventId = DB::table('outbox_messages')->where('event_type', 'workflow.transition.committed')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->value('event_id');
        $workflowPayload = DB::table('outbox_messages')->where('event_type', 'workflow.transition.committed')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->value('payload');
        $notificationIntent = DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->first();
        self::assertIsString($workflowEventId);
        self::assertNotNull($notificationIntent);
        $intentPayload = json_decode((string) $notificationIntent->payload, true, 512, JSON_THROW_ON_ERROR);
        $intent = $intentPayload['in_app_notification'];
        $intentKeys = array_keys($intent);
        sort($intentKeys);
        self::assertSame(['category', 'contract_business_version', 'contract_id', 'discipline', 'project_id', 'recipient_account_id', 'record_state', 'required_permission_id', 'requires_execution_appointment', 'source', 'source_event_key', 'system_notice_code', 'target_path', 'title'], $intentKeys);
        self::assertSame('rfi-response-issued', $intent['system_notice_code']);
        self::assertSame($workflowEventId, $intent['source_event_key']);
        self::assertSame(self::CONTRACTOR_ACCOUNT_ID, $intent['recipient_account_id']);
        self::assertSame(self::PROJECT_ID, $intent['project_id']);
        self::assertSame(self::CONTRACT_ID, $intent['contract_id']);
        self::assertSame(1, $intent['contract_business_version']);
        self::assertSame(['record_type' => 'site.rfi', 'record_id' => $rfiId, 'business_version' => 3], $intent['source']);
        self::assertSame('approved', $intent['category']);
        self::assertSame('A response was issued for your Site RFI.', $intent['title']);
        self::assertSame($notification->target_path, $intent['target_path']);
        self::assertSame('site.rfi.read', $intent['required_permission_id']);
        self::assertFalse($intent['requires_execution_appointment']);
        self::assertSame('Structural', $intent['discipline']);
        self::assertSame('answered', $intent['record_state']);
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'communications.in-app.requested')->where('aggregate_id', $rfiId)->count());
        self::assertSame(hash('sha256', implode('|', [$workflowEventId, self::CONTRACTOR_ACCOUNT_ID])), $notification->dedupe_key);
        self::assertIsString($workflowPayload);
        self::assertStringNotContainsString($answerText, $workflowPayload);
        self::assertStringNotContainsString($answerText, json_encode($intentPayload, JSON_THROW_ON_ERROR));

        $projectIntentRow = DB::table('outbox_messages')->where('event_type', 'communications.project-notification.requested')->where('aggregate_type', 'site.rfi')->where('aggregate_id', $rfiId)->first();
        self::assertNotNull($projectIntentRow);
        $projectIntentPayload = json_decode((string) $projectIntentRow->payload, true, 512, JSON_THROW_ON_ERROR);
        $projectIntent = $projectIntentPayload['project_notification'];
        $projectIntentKeys = array_keys($projectIntent);
        sort($projectIntentKeys);
        self::assertSame(['contract_id', 'project_id', 'recipient_account_id', 'source_business_version', 'source_event_id', 'source_record_id', 'source_type'], $projectIntentKeys);
        self::assertSame('site.rfi.answer', $projectIntent['source_type']);
        self::assertSame($workflowEventId, $projectIntent['source_event_id']);
        self::assertSame(self::PROJECT_ID, $projectIntent['project_id']);
        self::assertSame(self::CONTRACT_ID, $projectIntent['contract_id']);
        self::assertSame(self::CONTRACTOR_ACCOUNT_ID, $projectIntent['recipient_account_id']);
        self::assertSame($rfiId, $projectIntent['source_record_id']);
        self::assertSame(3, $projectIntent['source_business_version']);
        self::assertStringNotContainsString($answerText, json_encode($projectIntentPayload, JSON_THROW_ON_ERROR));
        $publishedIntent = new WorkflowOutboxMessagePublished(
            eventId: $projectIntentRow->event_id,
            eventType: $projectIntentRow->event_type,
            schemaVersion: (int) $projectIntentRow->schema_version,
            aggregateType: $projectIntentRow->aggregate_type,
            aggregateId: $projectIntentRow->aggregate_id,
            scopeCompanyId: $projectIntentRow->scope_company_id,
            scopeProjectId: $projectIntentRow->scope_project_id,
            payload: $projectIntentPayload,
            occurredAt: (string) $projectIntentRow->occurred_at,
            attempt: 1,
        );
        app(MaterializeSiteRfiAnswerProjectNotification::class)->consume($publishedIntent);
        app(MaterializeSiteRfiAnswerProjectNotification::class)->consume(new WorkflowOutboxMessagePublished(
            eventId: $projectIntentRow->event_id,
            eventType: $projectIntentRow->event_type,
            schemaVersion: (int) $projectIntentRow->schema_version,
            aggregateType: $projectIntentRow->aggregate_type,
            aggregateId: $projectIntentRow->aggregate_id,
            scopeCompanyId: $projectIntentRow->scope_company_id,
            scopeProjectId: $projectIntentRow->scope_project_id,
            payload: $projectIntentPayload,
            occurredAt: (string) $projectIntentRow->occurred_at,
            attempt: 2,
        ));
        self::assertSame(1, DB::table('project_notifications')->where('source_event_id', $workflowEventId)->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT_ID)->count());
        self::assertSame($projectIntentRow->occurred_at, DB::table('project_notifications')->where('source_event_id', $workflowEventId)->value('occurred_at'));
        self::assertDatabaseHas('site_project_notification_delivery_attempts', [
            'event_id' => $projectIntentRow->event_id,
            'source_event_id' => $workflowEventId,
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'contract_id' => self::CONTRACT_ID,
            'attempt_number' => 1,
            'outcome' => 'materialized',
        ]);
        self::assertSame(1, DB::table('site_project_notification_delivery_attempts')->where('event_id', $projectIntentRow->event_id)->count());
        $projectInbox = app(ProjectNotifications::class)->list($this->contractorUser, self::PROJECT_ID);
        self::assertSame('ready', $projectInbox['status']);
        self::assertContains('site-rfi-answer-issued', array_column($projectInbox['items'], 'code'));
        $projectNotice = collect($projectInbox['items'])->firstWhere('code', 'site-rfi-answer-issued');
        self::assertSame('/dashboard/site?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID.'#site-rfi-'.$rfiId, $projectNotice['targetPath']);
        $projectNoticeKeys = array_keys($projectNotice);
        sort($projectNoticeKeys);
        self::assertSame(['code', 'id', 'occurredAt', 'readAt', 'targetPath'], $projectNoticeKeys);
        $projectNoticeId = $projectNotice['id'];
        self::assertNull(DB::table('project_notifications')->where('id', $projectNoticeId)->value('read_at'));
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $revokedProjectInbox = app(ProjectNotifications::class)->list($this->contractorUser, self::PROJECT_ID);
        self::assertSame('ready', $revokedProjectInbox['status']);
        self::assertNotContains('site-rfi-answer-issued', array_column($revokedProjectInbox['items'], 'code'));
        self::assertSame('inaccessible', app(ProjectNotifications::class)->open($this->contractorUser, self::PROJECT_ID, $projectNoticeId)['status']);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->markRead($this->contractorUser, self::PROJECT_ID, $projectNoticeId)['status']);
        self::assertNull(DB::table('project_notifications')->where('id', $projectNoticeId)->value('read_at'));
        app(MaterializeSiteRfiAnswerProjectNotification::class)->consume(new WorkflowOutboxMessagePublished(
            eventId: '90000000-0000-0000-0000-000000000001',
            eventType: 'communications.project-notification.requested',
            schemaVersion: 1,
            aggregateType: 'site.rfi',
            aggregateId: $rfiId,
            scopeCompanyId: self::CONSULTANT_COMPANY_ID,
            scopeProjectId: self::PROJECT_ID,
            payload: $projectIntentPayload,
            occurredAt: (string) $projectIntentRow->occurred_at,
            attempt: 1,
        ));
        self::assertDatabaseHas('site_project_notification_delivery_attempts', [
            'event_id' => '90000000-0000-0000-0000-000000000001',
            'recipient_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID,
            'outcome' => 'suppressed',
            'failure_code' => 'current-authority-unavailable',
        ]);
        self::assertSame(1, DB::table('project_notifications')->where('source_event_id', $workflowEventId)->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT_ID)->count());
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['status' => 'active', 'revoked_at' => null]);
        CustomerAccount::query()->whereKey(self::CONTRACTOR_ACCOUNT_ID)->update(['status' => 'inactive', 'record_version' => 2]);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->list($this->contractorUser, self::PROJECT_ID)['status']);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->open($this->contractorUser, self::PROJECT_ID, $projectNoticeId)['status']);
        self::assertSame('inaccessible', app(ProjectNotifications::class)->markRead($this->contractorUser, self::PROJECT_ID, $projectNoticeId)['status']);
        self::assertNull(DB::table('project_notifications')->where('id', $projectNoticeId)->value('read_at'));
        CustomerAccount::query()->whereKey(self::CONTRACTOR_ACCOUNT_ID)->update(['status' => 'active', 'record_version' => 3]);

        app(RecordSiteNotification::class)->record(
            $intent['source_event_key'], $intent['recipient_account_id'], $intent['project_id'], $intent['contract_id'],
            $intent['category'], $intent['title'], $intent['target_path'], $intent['required_permission_id'],
            $intent['requires_execution_appointment'], $intent['discipline'], now(), $intent['source'], $intent['system_notice_code'],
        );
        self::assertSame(1, DB::table('site_notifications')->where('recipient_customer_account_id', self::CONTRACTOR_ACCOUNT_ID)->where('source_record_id', $rfiId)->count());
    }

    public function test_answer_requires_the_exact_current_design_revision_linked_to_the_rfi_drawing(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000026';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Wrong drawing source', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000099', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->designUser);

        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000026', 'businessVersion' => 1], 'answer' => 'Use the approved revision.', 'requiresReinspection' => false, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-wrong-drawing', 'If-Match' => '"2"'])->assertConflict();
    }

    public function test_answer_attachment_upload_requires_the_rfi_exact_current_drawing_and_discipline(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000027';
        $answerId = '86000000-0000-0000-0000-000000000027';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Wrong attachment source', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000099', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        Passport::actingAs($this->designUser);

        $this->post('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/answers/'.$answerId.'/attachments', ['file' => UploadedFile::fake()->create('answer.pdf', 8, 'application/pdf')], ['Idempotency-Key' => 'answer-attach-red'])->assertNotFound();
        self::assertSame(0, DB::table('controlled_file_versions')->where('owning_record_id', $answerId)->count());
    }

    public function test_design_consultant_cannot_answer_outside_the_current_drawing_discipline_grant(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000024';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Structural question', 'question' => 'Question.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['restrictions' => ['phases' => ['Execution'], 'disciplines' => ['Electrical'], 'recordStates' => ['routed']]]);
        Passport::actingAs($this->designUser);

        $this->postJson('/api/v1/site/rfis/'.$rfiId.'/commands:answer', ['target' => ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => 2], 'contractId' => self::CONTRACT_ID, 'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000024', 'businessVersion' => 1], 'answer' => 'Answer.', 'requiresReinspection' => false, 'attachmentFileVersionIds' => []], ['Idempotency-Key' => 'site-rfi-answer-wrong-discipline', 'If-Match' => '"2"'])->assertForbidden();
    }

    public function test_design_response_options_show_only_routed_questions_and_their_exact_current_design_source(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000025';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Clarify beam detail', 'question' => 'Confirm the detail.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_rfi_routes')->insert(['id' => '86000000-0000-0000-0000-000000000025', 'rfi_id' => $rfiId, 'assigned_by_customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID, 'assigned_by_company_id' => self::CONSULTANT_COMPANY_ID, 'assigned_to_customer_account_id' => self::EXECUTION_ENGINEER_ACCOUNT_ID, 'assigned_to_company_id' => self::CONSULTANT_COMPANY_ID, 'execution_appointment_id' => '82000000-0000-0000-0000-000000000001', 'assigned_at' => now(), 'business_version' => 2, 'created_at' => now()]);
        Passport::actingAs($this->designUser);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-response-options')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $rfiId)
            ->assertJsonPath('data.items.0.state', 'routed')
            ->assertJsonPath('data.items.0.designRevisionRef.recordId', '84000000-0000-0000-0000-000000000003')
            ->assertJsonPath('data.items.0.designRevisionRef.businessVersion', 1)
            ->assertJsonMissingPath('data.items.0.designFileVersionId')
            ->assertJsonMissingPath('data.items.0.storageLocation')
            ->assertJsonCount(1, 'data.items');

        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-response-options')->assertNotFound();
    }

    public function test_rfi_history_read_is_scoped_to_the_submitting_contractor_with_current_read_grant(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000005';
        $fileVersionId = '87000000-0000-0000-0000-000000000005';
        DB::table('site_rfis')->insert([
            'id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1,
            'subject' => 'Private', 'question' => 'Private question.', 'drawing_refs' => '[]',
            'attachment_refs' => json_encode([['fileVersionId' => $fileVersionId, 'fileId' => '87000000-0000-0000-0000-000000000006', 'objectVersionId' => 'private-storage-locator', 'checksumSha256' => str_repeat('a', 64), 'scope' => ['projectId' => self::PROJECT_ID, 'contractId' => self::CONTRACT_ID], 'owningBusinessVersion' => ['recordType' => 'site-rfi-question', 'recordId' => $rfiId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR),
            'state' => 'submitted', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID,
            'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('controlled_file_versions')->insert([
            'id' => $fileVersionId, 'file_version_id' => $fileVersionId, 'file_id' => '87000000-0000-0000-0000-000000000006',
            'filename' => 'question-markup.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID,
            'uploader_company_id' => self::CONTRACTOR_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'private-storage-locator',
            'checksum_sha256' => str_repeat('a', 64), 'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONTRACTOR_COMPANY_ID,
            'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'site-rfi-question', 'owning_record_id' => $rfiId,
            'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now(),
        ]);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertNotFound();
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted', 'routed', 'answered']]]);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)
            ->assertOk()->assertJsonPath('data.ref.recordId', $rfiId)->assertJsonPath('data.question', 'Private question.')
            ->assertJsonPath('data.attachmentRefs.0.fileVersionId', $fileVersionId)
            ->assertJsonPath('data.attachmentRefs.0.filename', 'question-markup.pdf')
            ->assertJsonMissingPath('data.attachmentRefs.0.fileId')
            ->assertJsonMissingPath('data.attachmentRefs.0.objectVersionId')
            ->assertJsonMissingPath('data.attachmentRefs.0.checksumSha256')
            ->assertJsonMissingPath('data.attachmentRefs.0.scope')
            ->assertJsonMissingPath('data.attachmentRefs.0.owningBusinessVersion');
    }

    public function test_contractor_rfi_history_shows_only_its_own_currently_readable_questions_and_formal_answers(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000022';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Beam detail', 'question' => 'Confirm reinforcement spacing.', 'drawing_refs' => json_encode([['recordType' => 'shop-drawing', 'recordId' => '77000000-0000-0000-0000-000000000001', 'businessVersion' => 1]], JSON_THROW_ON_ERROR), 'attachment_refs' => '[]', 'state' => 'answered', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 3, 'record_version' => 3, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_rfi_answers')->insert(['id' => '86000000-0000-0000-0000-000000000022', 'rfi_id' => $rfiId, 'answer' => 'Use the current approved Revision A detail.', 'design_drawing_id' => '84000000-0000-0000-0000-000000000001', 'design_revision_id' => '84000000-0000-0000-0000-000000000003', 'design_revision_business_version' => 1, 'design_file_version_id' => '85000000-0000-0000-0000-000000000001', 'attachment_refs' => '[]', 'responded_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'responded_by_company_id' => self::CONSULTANT_COMPANY_ID, 'issued_at' => now(), 'business_version' => 1, 'created_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['submitted', 'routed', 'answered']]]);
        CustomerAccount::query()->create(['id' => '74000000-0000-0000-0000-000000000099', 'company_id' => self::CONTRACTOR_COMPANY_ID, 'label' => 'Other Contractor Engineer', 'status' => 'active', 'record_version' => 1]);
        DB::table('site_rfis')->insert(['id' => '81000000-0000-0000-0000-000000000023', 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Other account', 'question' => 'Private to another account.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'submitted', 'submitted_by_customer_account_id' => '74000000-0000-0000-0000-000000000099', 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.id', $rfiId)
            ->assertJsonPath('data.items.0.state', 'answered')
            ->assertJsonPath('data.items.0.question', 'Confirm reinforcement spacing.')
            ->assertJsonPath('data.items.0.answer.text', 'Use the current approved Revision A detail.')
            ->assertJsonPath('data.items.0.answer.answerRef', ['recordType' => 'site-rfi-answer', 'recordId' => '86000000-0000-0000-0000-000000000022', 'businessVersion' => 1])
            ->assertJsonPath('data.items.0.answer.designRevisionRef', ['recordType' => 'design-drawing-revision', 'recordId' => '84000000-0000-0000-0000-000000000003', 'businessVersion' => 1])
            ->assertJsonMissingPath('data.items.0.answer.fileVersionId')
            ->assertJsonCount(1, 'data.items');
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit']]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')->assertNotFound();
    }

    public function test_rfi_attachment_download_requires_history_access_exact_reference_and_records_site_audit(): void
    {
        Storage::fake('local');
        $rfiId = '81000000-0000-0000-0000-000000000028';
        $answerId = '86000000-0000-0000-0000-000000000028';
        $fileId = '87000000-0000-0000-0000-000000000028';
        $questionFileId = '87000000-0000-0000-0000-000000000031';
        $bytes = 'private RFI answer attachment';
        $checksum = hash('sha256', $bytes);
        $questionBytes = 'private RFI question attachment';
        $questionChecksum = hash('sha256', $questionBytes);
        Storage::disk('local')->put('controlled-evidence/originals/site-rfi-answer-v1', $bytes);
        Storage::disk('local')->put('controlled-evidence/originals/site-rfi-question-v1', $questionBytes);
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Private answer evidence', 'question' => 'Please clarify.', 'drawing_refs' => '[]', 'attachment_refs' => json_encode([['fileVersionId' => $questionFileId, 'owningBusinessVersion' => ['recordType' => 'site-rfi-question', 'recordId' => $rfiId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR), 'state' => 'answered', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 3, 'record_version' => 3, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('site_rfi_answers')->insert(['id' => $answerId, 'rfi_id' => $rfiId, 'answer' => 'See attached.', 'design_drawing_id' => '84000000-0000-0000-0000-000000000001', 'design_revision_id' => '84000000-0000-0000-0000-000000000003', 'design_revision_business_version' => 1, 'design_file_version_id' => '85000000-0000-0000-0000-000000000001', 'attachment_refs' => json_encode([['fileVersionId' => $fileId, 'owningBusinessVersion' => ['recordType' => 'site-rfi-answer', 'recordId' => $answerId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR), 'responded_by_customer_account_id' => self::DESIGN_ACCOUNT_ID, 'responded_by_company_id' => self::CONSULTANT_COMPANY_ID, 'issued_at' => now(), 'business_version' => 1, 'created_at' => now()]);
        DB::table('controlled_file_versions')->insert(['id' => $fileId, 'file_version_id' => $fileId, 'file_id' => '87000000-0000-0000-0000-000000000029', 'filename' => 'answer-note.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::DESIGN_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'site-rfi-answer-v1', 'checksum_sha256' => $checksum, 'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONSULTANT_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'site-rfi-answer', 'owning_record_id' => $answerId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now()]);
        DB::table('controlled_file_versions')->insert(['id' => $questionFileId, 'file_version_id' => $questionFileId, 'file_id' => '87000000-0000-0000-0000-000000000032', 'filename' => 'question-markup.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID, 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'site-rfi-question-v1', 'checksum_sha256' => $questionChecksum, 'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONTRACTOR_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'owning_record_type' => 'site-rfi-question', 'owning_record_id' => $rfiId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['answered']]]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfi-history')
            ->assertOk()
            ->assertJsonPath('data.items.0.answer.attachments.0.fileVersionId', $fileId)
            ->assertJsonPath('data.items.0.answer.attachments.0.filename', 'answer-note.pdf')
            ->assertJsonPath('data.items.0.attachments.0.fileVersionId', $questionFileId)
            ->assertJsonMissingPath('data.items.0.answer.attachments.0.object_version_id');

        $questionDownload = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/question/'.$questionFileId);
        $questionDownload->assertOk()->assertHeader('Content-Length', (string) strlen($questionBytes));
        self::assertSame($questionBytes, $questionDownload->streamedContent());

        $attachmentUrl = '/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/answer/'.$fileId;
        $head = $this->call('HEAD', $attachmentUrl);
        $head->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($bytes));
        self::assertStringContainsString('private', (string) $head->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $head->headers->get('Cache-Control'));
        self::assertSame('', $head->streamedContent());
        self::assertSame(1, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'started')->count());
        self::assertSame(0, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'completed')->count());

        $download = $this->get($attachmentUrl);
        $download->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Length', (string) strlen($bytes));
        self::assertStringContainsString('private', (string) $download->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', (string) $download->headers->get('Cache-Control'));
        self::assertSame($bytes, $download->streamedContent());
        self::assertSame(2, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'started')->count());
        self::assertSame(1, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'completed')->where('bytes_sent', strlen($bytes))->count());

        $otherId = '87000000-0000-0000-0000-000000000030';
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/answer/'.$otherId)->assertNotFound();
        Passport::actingAs(User::factory()->create());
        $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/answer/'.$fileId)->assertNotFound();
        self::assertSame(2, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'started')->count());

        $foreignCompanyId = '73000000-0000-0000-0000-000000000099';
        $foreignAccountId = '74000000-0000-0000-0000-000000000099';
        $foreignUser = User::factory()->create();
        Company::query()->create(['id' => $foreignCompanyId, 'label' => 'Synthetic Foreign Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => $foreignAccountId, 'company_id' => $foreignCompanyId, 'label' => 'Foreign RFI Reader', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $foreignAccountId, 'user_id' => $foreignUser->id]);
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000099', 'customer_account_id' => $foreignAccountId, 'company_id' => $foreignCompanyId,
            'role_id' => 'contractor-site-engineer', 'permission_ids' => ['site.rfi.read'], 'context' => [],
            'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['answered']],
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT_ID, 'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT_ID, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $foreignAccountId, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null,
        ]);
        $fileVersions = \Mockery::mock(FileVersionRepository::class)->shouldIgnoreMissing();
        $fileVersions->shouldNotReceive('findOriginalVersionForOwner');
        $this->app->instance(FileVersionRepository::class, $fileVersions);
        $privateFiles = \Mockery::mock(PrivateEvidenceDeliveryRepository::class)->shouldIgnoreMissing();
        $privateFiles->shouldNotReceive('findOriginal');
        $this->app->instance(PrivateEvidenceDeliveryRepository::class, $privateFiles);
        $privateObjects = \Mockery::mock(PrivateEvidenceObjectStore::class)->shouldIgnoreMissing();
        $privateObjects->shouldNotReceive('open');
        $this->app->instance(PrivateEvidenceObjectStore::class, $privateObjects);
        Passport::actingAs($foreignUser);
        $foreignAttachment = $this->getJson('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/answer/'.$fileId)
            ->assertNotFound()
            ->assertJsonPath('error.code', 'RFI_ATTACHMENT_NOT_FOUND');
        self::assertStringNotContainsString($rfiId, $foreignAttachment->getContent());
        self::assertStringNotContainsString($answerId, $foreignAttachment->getContent());
        self::assertStringNotContainsString($fileId, $foreignAttachment->getContent());
        self::assertStringNotContainsString('answer-note.pdf', $foreignAttachment->getContent());
        self::assertStringNotContainsString($bytes, $foreignAttachment->getContent());
        self::assertFalse($foreignAttachment->headers->has('Content-Disposition'));
        self::assertFalse($foreignAttachment->headers->has('Content-Length'));
        self::assertSame(2, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'started')->count());
        self::assertSame(1, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->where('event_type', 'completed')->count());
    }

    public function test_rfi_attachment_with_an_unstatable_private_stream_returns_unavailable_without_audit(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000040';
        $fileId = '87000000-0000-0000-0000-000000000040';
        $bytes = 'private unstatable RFI attachment';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Private attachment', 'question' => 'Please clarify.', 'drawing_refs' => '[]', 'attachment_refs' => json_encode([['fileVersionId' => $fileId, 'owningBusinessVersion' => ['recordType' => 'site-rfi-question', 'recordId' => $rfiId, 'businessVersion' => 1]]], JSON_THROW_ON_ERROR), 'state' => 'answered', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 1, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('controlled_file_versions')->insert(['id' => $fileId, 'file_version_id' => $fileId, 'file_id' => '87000000-0000-0000-0000-000000000041', 'filename' => 'unstatable-rfi.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID, 'uploader_company_id' => self::CONTRACTOR_COMPANY_ID, 'server_recorded_at' => now(), 'object_version_id' => 'unstatable-rfi-object', 'checksum_sha256' => hash('sha256', $bytes), 'project_id' => self::PROJECT_ID, 'scope_company_id' => self::CONTRACTOR_COMPANY_ID, 'scope_contract_id' => self::CONTRACT_ID, 'scope_tender_id' => null, 'owning_record_type' => 'site-rfi-question', 'owning_record_id' => $rfiId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000001')->update(['permission_ids' => ['site.rfi.submit', 'site.rfi.read'], 'restrictions' => ['phases' => ['Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['answered']]]);
        Passport::actingAs($this->contractorUser);

        if (! in_array('unstatable-site-rfi-attachment', stream_get_wrappers(), true)) {
            stream_wrapper_register('unstatable-site-rfi-attachment', UnstatableSiteRfiAttachmentStream::class);
        }
        UnstatableSiteRfiAttachmentStream::$closeCount = 0;
        app()->instance(PrivateEvidenceObjectStore::class, new class implements PrivateEvidenceObjectStore
        {
            public function store(UploadedFile $file, string $objectVersionId): StoredEvidenceObjectVersion
            {
                throw new \LogicException('This test never stores through the object fake.');
            }

            public function open(string $objectVersionId, string $expectedChecksumSha256): mixed
            {
                return fopen('unstatable-site-rfi-attachment://rfi', 'r');
            }

            public function discardUncommitted(string $objectVersionId): void {}
        });

        $response = $this->get('/api/v1/contracts/'.self::CONTRACT_ID.'/site/rfis/'.$rfiId.'/attachments/question/'.$fileId);

        $response->assertStatus(503)->assertJsonPath('error.code', 'EVIDENCE_UNAVAILABLE')
            ->assertDontSee($bytes, false)
            ->assertDontSee('unstatable-rfi.pdf', false)
            ->assertHeaderMissing('Content-Disposition')
            ->assertHeaderMissing('Content-Length')
            ->assertHeaderMissing('X-Content-Type-Options');
        self::assertSame(1, UnstatableSiteRfiAttachmentStream::$closeCount);
        self::assertSame(0, DB::table('site_rfi_attachment_download_audits')->where('file_version_id', $fileId)->whereIn('event_type', ['started', 'completed'])->count());
    }

    public function test_design_rfi_read_needs_the_exact_current_design_appointment_even_with_a_broad_grant(): void
    {
        $rfiId = '81000000-0000-0000-0000-000000000006';
        DB::table('site_rfis')->insert(['id' => $rfiId, 'project_id' => self::PROJECT_ID, 'contract_id' => self::CONTRACT_ID, 'contract_business_version' => 1, 'subject' => 'Design scope', 'question' => 'Clarify detail.', 'drawing_refs' => '[]', 'attachment_refs' => '[]', 'state' => 'routed', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'submitted_by_company_id' => self::CONTRACTOR_COMPANY_ID, 'submitted_at' => now(), 'business_version' => 2, 'record_version' => 2, 'created_at' => now(), 'updated_at' => now()]);
        ScopedAccessGrant::query()->whereKey('80000000-0000-0000-0000-000000000004')->update(['permission_ids' => ['site.rfi.respond', 'site.rfi.read']]);
        Passport::actingAs($this->designUser);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertOk();
        DB::table('design_appointments')->where('id', '83000000-0000-0000-0000-000000000001')->update(['status' => 'revoked']);
        $this->getJson('/api/v1/site/rfis/'.$rfiId.'?projectId='.self::PROJECT_ID.'&contractId='.self::CONTRACT_ID)->assertNotFound();
    }
}

final class UnstatableManualSiteNcrEvidenceStream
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

final class UnstatableSiteRfiAttachmentStream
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
