<?php

namespace Tests\Feature\Contracts;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Passport\Passport;
use Tests\Support\SeedsCompanyOperationalSubscription;
use Tests\TestCase;

final class ContractSiteHandoverTest extends TestCase
{
    use RefreshDatabase;
    use SeedsCompanyOperationalSubscription;

    private const OWNER_COMPANY = '55000000-0000-0000-0000-000000000011';

    private const CONTRACTOR_COMPANY = '55000000-0000-0000-0000-000000000012';

    private const CONSULTANT_COMPANY = '55000000-0000-0000-0000-000000000013';

    private const PROJECT = '75000000-0000-0000-0000-000000000011';

    private const CONTRACT = '76000000-0000-0000-0000-000000000011';

    private const OWNER_PM = '65000000-0000-0000-0000-000000000011';

    private const CONTRACTOR_SM = '65000000-0000-0000-0000-000000000012';

    private const RESIDENT_ENGINEER = '65000000-0000-0000-0000-000000000013';

    /** @var array<string, User> */
    private array $users = [];

    private function setUpAuthorities(): void
    {
        foreach ([
            [self::OWNER_COMPANY, 'Synthetic Owner', ['Client']],
            [self::CONTRACTOR_COMPANY, 'Synthetic Contractor', ['Contractor']],
            [self::CONSULTANT_COMPANY, 'Synthetic Execution Consultant', ['Consultant']],
        ] as [$id, $label, $types]) {
            Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => $types, 'status' => 'active', 'record_version' => 1]);
        }

        Project::query()->create([
            'id' => self::PROJECT,
            'label' => 'Synthetic handover project',
            'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => User::factory()->create()->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:handover-project:v1'],
        ]);

        DB::table('contracts')->insert([
            'id' => self::CONTRACT,
            'project_id' => self::PROJECT,
            'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => '78000000-0000-0000-0000-000000000011',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000012', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000011',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked',
            'business_version' => 2,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('contracts')->insert([
            'id' => '76000000-0000-0000-0000-000000000012',
            'project_id' => self::PROJECT,
            'owner_company_id' => self::OWNER_COMPANY,
            'awarded_company_id' => self::CONTRACTOR_COMPANY,
            'tender_package_id' => '78000000-0000-0000-0000-000000000021',
            'tender_business_version' => 1,
            'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '78000000-0000-0000-0000-000000000022', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '79000000-0000-0000-0000-000000000021',
            'state' => 'Active',
            'programme_status' => 'PendingApproval',
            'site_activation' => 'Locked',
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('execution_appointments')->insert([
            'id' => '77000000-0000-0000-0000-000000000011',
            'project_id' => self::PROJECT,
            'contract_id' => self::CONTRACT,
            'company_id' => self::CONSULTANT_COMPANY,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->createAuthority(self::OWNER_PM, self::OWNER_COMPANY, 'owner-project-manager', ['contract.handover.sign', 'contract.read']);
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(),
            'customer_account_id' => self::OWNER_PM,
            'company_id' => self::OWNER_COMPANY,
            'role_id' => 'owner-project-manager',
            'permission_ids' => ['project.read'],
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::OWNER_PM,
            'grant_version' => 2,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
        $this->createAuthority(self::CONTRACTOR_SM, self::CONTRACTOR_COMPANY, 'contractor-site-manager', ['contract.handover.sign']);
        $this->createAuthority(self::RESIDENT_ENGINEER, self::CONSULTANT_COMPANY, 'execution-resident-engineer', ['contract.handover.create', 'contract.handover.sign']);
        $this->seedCompanyOperationalSubscription(self::OWNER_COMPANY, self::OWNER_PM);
        $this->seedCompanyOperationalSubscription(self::CONTRACTOR_COMPANY, self::CONTRACTOR_SM);
        $this->seedCompanyOperationalSubscription(self::CONSULTANT_COMPANY, self::RESIDENT_ENGINEER);
    }

    public function test_three_current_party_signoffs_unlock_only_the_contract_while_programme_is_pending(): void
    {
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $created = $this->withHeader('Idempotency-Key', 'handover-create-1')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', [
            'expected_contract_record_version' => 1,
            'contract_business_version' => 2,
            'effective_date' => '2026-10-26',
            'inspection_date' => '2026-10-25',
            'site_conditions' => 'Access and boundary inspected.',
            'constraints' => 'North access requires a permit.',
            'observations' => 'Temporary fencing is in place.',
            'designated_owner_project_manager_id' => self::OWNER_PM,
            'designated_contractor_site_manager_id' => self::CONTRACTOR_SM,
        ])->assertCreated()
            ->assertJsonPath('data.state', 'pending')
            ->assertJsonPath('data.missing_roles', ['owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer'])
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonPath('data.programme_status', 'PendingApproval');

        $handoverId = $created->json('data.ref.record_id');

        Passport::actingAs($this->users[self::OWNER_PM]);
        $handoverRead = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover');
        self::assertSame(200, $handoverRead->status(), json_encode($handoverRead->json(), JSON_THROW_ON_ERROR));
        $handoverRead
            ->assertJsonPath('data.contract_record_version', 2)
            ->assertJsonPath('data.handover.id', $handoverId)
            ->assertJsonPath('data.handover.business_version', 1)
            ->assertJsonPath('data.handover.designated_resident_engineer_id', self::RESIDENT_ENGINEER)
            ->assertJsonPath('data.handover.signatures', []);
        $this->getJson('/api/v1/projects/'.self::PROJECT.'/contracts')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.contract_id', self::CONTRACT)
            ->assertJsonPath('data.0.site_activation', 'Locked');

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $replayed = $this->withHeader('Idempotency-Key', 'handover-create-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertOk();
        self::assertSame($handoverId, $replayed->json('data.ref.record_id'));

        $changed = $this->handoverRequest();
        $changed['observations'] = 'Changed input cannot reuse the original command key.';
        $this->withHeader('Idempotency-Key', 'handover-create-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $changed)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'IDEMPOTENCY_CONFLICT');

        $secondHandover = $this->handoverRequest();
        $secondHandover['expected_contract_record_version'] = 2;
        $this->withHeader('Idempotency-Key', 'second-handover')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $secondHandover)
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'HANDOVER_REVISION_REQUIRED');

        foreach ([self::OWNER_PM, self::CONTRACTOR_SM, self::RESIDENT_ENGINEER] as $index => $accountId) {
            Passport::actingAs($this->users[$accountId]);
            $response = $this->withHeader('Idempotency-Key', 'handover-sign-'.($index + 1))->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])->assertCreated();

            if ($index < 2) {
                $response->assertJsonPath('data.state', 'pending')->assertJsonPath('data.site_activation', 'Locked');
            } else {
                $response->assertJsonPath('data.state', 'active')->assertJsonPath('data.missing_roles', [])->assertJsonPath('data.site_activation', 'Available');
            }
        }

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')
            ->assertOk()
            ->assertJsonPath('data.site_activation', 'Available')
            ->assertJsonCount(3, 'data.handover.signatures');

        $this->assertDatabaseHas('contracts', [
            'id' => self::CONTRACT,
            'site_activation' => 'Available',
            'programme_status' => 'PendingApproval',
        ]);
        $acceptedLoaRef = json_decode((string) DB::table('contracts')->where('id', self::CONTRACT)->value('accepted_loa_ref'), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('tender.loa', $acceptedLoaRef['recordType']);
        self::assertSame('78000000-0000-0000-0000-000000000012', $acceptedLoaRef['recordId']);
        self::assertSame(1, $acceptedLoaRef['businessVersion']);
        $this->assertDatabaseCount('contract_site_handover_signatures', 3);
        $requiredRef = DB::table('contracts')->where('id', self::CONTRACT)->value('required_handover_ref');
        self::assertSame(['recordId' => $handoverId, 'recordType' => 'site-handover', 'businessVersion' => 1], json_decode($requiredRef, true, 512, JSON_THROW_ON_ERROR));
    }

    public function test_scoped_field_documents_return_only_current_approved_site_drawings_with_exact_source_pins(): void
    {
        $this->setUpAuthorities();
        DB::table('site_contractor_drawings')->insert([
            [
                'id' => '86000000-0000-0000-0000-000000000011',
                'project_id' => self::PROJECT,
                'contract_id' => self::CONTRACT,
                'contract_business_version' => 2,
                'contractor_company_id' => self::CONTRACTOR_COMPANY,
                'design_drawing_id' => '87000000-0000-0000-0000-000000000011',
                'design_revision_id' => '88000000-0000-0000-0000-000000000011',
                'design_revision_business_version' => 4,
                'design_file_version_id' => '89000000-0000-0000-0000-000000000011',
                'file_version_id' => '90000000-0000-0000-0000-000000000011',
                'evidence_ref' => json_encode(['scope' => ['contractId' => self::CONTRACT]], JSON_THROW_ON_ERROR),
                'discipline' => 'structural',
                'drawing_number' => 'S-11',
                'title' => 'Approved structural field drawing',
                'status' => 'approved-for-field',
                'submitted_by_customer_account_id' => self::CONTRACTOR_SM,
                'reviewed_by_customer_account_id' => self::RESIDENT_ENGINEER,
                'review_reason' => 'Approved for field use.',
                'submitted_at' => now(),
                'reviewed_at' => now(),
                'business_version' => 2,
                'record_version' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => '86000000-0000-0000-0000-000000000012',
                'project_id' => self::PROJECT,
                'contract_id' => self::CONTRACT,
                'contract_business_version' => 2,
                'contractor_company_id' => self::CONTRACTOR_COMPANY,
                'design_drawing_id' => '87000000-0000-0000-0000-000000000012',
                'design_revision_id' => '88000000-0000-0000-0000-000000000012',
                'design_revision_business_version' => 4,
                'design_file_version_id' => '89000000-0000-0000-0000-000000000012',
                'file_version_id' => '90000000-0000-0000-0000-000000000012',
                'evidence_ref' => json_encode(['scope' => ['contractId' => self::CONTRACT]], JSON_THROW_ON_ERROR),
                'discipline' => 'structural',
                'drawing_number' => 'S-12',
                'title' => 'Submitted only',
                'status' => 'submitted',
                'submitted_by_customer_account_id' => self::CONTRACTOR_SM,
                'reviewed_by_customer_account_id' => null,
                'review_reason' => null,
                'submitted_at' => now(),
                'reviewed_at' => null,
                'business_version' => 1,
                'record_version' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => '86000000-0000-0000-0000-000000000013',
                'project_id' => self::PROJECT,
                'contract_id' => self::CONTRACT,
                'contract_business_version' => 1,
                'contractor_company_id' => self::CONTRACTOR_COMPANY,
                'design_drawing_id' => '87000000-0000-0000-0000-000000000013',
                'design_revision_id' => '88000000-0000-0000-0000-000000000013',
                'design_revision_business_version' => 3,
                'design_file_version_id' => '89000000-0000-0000-0000-000000000013',
                'file_version_id' => '90000000-0000-0000-0000-000000000013',
                'evidence_ref' => json_encode(['scope' => ['contractId' => self::CONTRACT]], JSON_THROW_ON_ERROR),
                'discipline' => 'structural',
                'drawing_number' => 'S-13',
                'title' => 'Superseded contract version',
                'status' => 'approved-for-field',
                'submitted_by_customer_account_id' => self::CONTRACTOR_SM,
                'reviewed_by_customer_account_id' => self::RESIDENT_ENGINEER,
                'review_reason' => 'Approved for field use.',
                'submitted_at' => now(),
                'reviewed_at' => now(),
                'business_version' => 2,
                'record_version' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        Passport::actingAs($this->users[self::OWNER_PM]);

        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/field-documents')
            ->assertOk()
            ->assertJsonPath('programme_status', 'PendingApproval')
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.discipline', 'structural')
            ->assertJsonPath('data.0.shop_revision', [
                'record_type' => 'shop-drawing',
                'record_id' => '86000000-0000-0000-0000-000000000011',
                'business_version' => 2,
            ])
            ->assertJsonPath('data.0.design_revision', [
                'record_type' => 'design.drawing-revision',
                'record_id' => '88000000-0000-0000-0000-000000000011',
                'business_version' => 4,
            ])
            ->assertJsonPath('data.0.design_revision_id', '88000000-0000-0000-0000-000000000011')
            ->assertJsonPath('data.0.file_version_id', '90000000-0000-0000-0000-000000000011')
            ->assertJsonPath('data.0.field_eligible', true);
    }

    public function test_handovers_cannot_be_created_for_an_inactive_contract_or_by_an_unappointed_resident_engineer(): void
    {
        $this->setUpAuthorities();
        DB::table('contracts')->where('id', self::CONTRACT)->update(['state' => 'Draft']);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $this->withHeader('Idempotency-Key', 'inactive-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertNotFound();

        DB::table('contracts')->where('id', self::CONTRACT)->update(['state' => 'Active']);
        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->withHeader('Idempotency-Key', 'owner-cannot-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertForbidden();

        DB::table('execution_appointments')->where('contract_id', self::CONTRACT)->update(['status' => 'revoked']);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);

        $this->withHeader('Idempotency-Key', 'unappointed-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertNotFound();

        $this->assertDatabaseCount('contract_site_handover_revisions', 0);
    }

    public function test_only_the_current_resident_engineer_can_read_active_exact_contract_eligible_signers(): void
    {
        $this->setUpAuthorities();
        $expiredOwner = '65000000-0000-0000-0000-000000000014';
        $inactiveContractor = '65000000-0000-0000-0000-000000000015';
        $wrongContractOwner = '65000000-0000-0000-0000-000000000016';
        $wrongCompanyOwner = '65000000-0000-0000-0000-000000000017';
        $this->createAuthority($expiredOwner, self::OWNER_COMPANY, 'owner-project-manager', ['contract.handover.sign']);
        $this->createAuthority($inactiveContractor, self::CONTRACTOR_COMPANY, 'contractor-site-manager', ['contract.handover.sign']);
        $this->createAuthority($wrongContractOwner, self::OWNER_COMPANY, 'owner-project-manager', ['contract.handover.sign']);
        $this->createAuthority($wrongCompanyOwner, self::CONTRACTOR_COMPANY, 'owner-project-manager', ['contract.handover.sign']);
        ScopedAccessGrant::query()->where('customer_account_id', $expiredOwner)->update(['effective_until' => now()->subMinute()]);
        CustomerAccount::query()->where('id', $inactiveContractor)->update(['status' => 'inactive']);
        ScopedAccessGrant::query()->where('customer_account_id', $wrongContractOwner)->update([
            'scope_contract_id' => '76000000-0000-0000-0000-000000000012',
        ]);

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $response = $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover/eligible-signers')->assertOk();

        $response
            ->assertJsonPath('data.owner_project_managers.0.account_id', self::OWNER_PM)
            ->assertJsonPath('data.owner_project_managers.0.label', 'owner-project-manager')
            ->assertJsonPath('data.contractor_site_managers.0.account_id', self::CONTRACTOR_SM)
            ->assertJsonPath('data.contractor_site_managers.0.label', 'contractor-site-manager')
            ->assertJsonMissingPath('data.owner_project_managers.0.company_id')
            ->assertJsonMissingPath('data.owner_project_managers.0.permission_ids');
        self::assertCount(1, $response->json('data.owner_project_managers'));
        self::assertCount(1, $response->json('data.contractor_site_managers'));

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover/eligible-signers')->assertForbidden();

        ScopedAccessGrant::query()->where('customer_account_id', self::CONTRACTOR_SM)->update(['status' => 'revoked']);
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover/eligible-signers')
            ->assertOk()
            ->assertJsonCount(0, 'data.contractor_site_managers');
    }

    public function test_a_signer_cannot_sign_for_another_party_or_repeat_a_signature(): void
    {
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handover = $this->withHeader('Idempotency-Key', 'duplicate-create')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())->assertCreated()->json('data.ref.record_id');

        $this->withHeader('Idempotency-Key', 're-sign-1')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handover.'/commands:sign', ['expected_handover_version' => 1])
            ->assertCreated();
        $this->withHeader('Idempotency-Key', 're-sign-2')->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handover.'/commands:sign', ['expected_handover_version' => 1])
            ->assertStatus(409)
            ->assertJsonPath('error.code', 'HANDOVER_SIGNATURE_ALREADY_RECORDED');

        $this->assertDatabaseCount('contract_site_handover_signatures', 1);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);
    }

    public function test_revoked_handover_signer_is_forbidden_without_command_or_signature_side_effects(): void
    {
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'revoked-sign-handover-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()
            ->json('data.ref.record_id');
        $revisionId = DB::table('contract_site_handover_revisions')
            ->where('handover_id', $handoverId)
            ->where('business_version', 1)
            ->value('id');

        $signatureCount = DB::table('contract_site_handover_signatures')->where('handover_revision_id', $revisionId)->count();
        $auditCount = DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count();
        $outboxCount = DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count();
        $contractRecordVersion = DB::table('contracts')->where('id', self::CONTRACT)->value('record_version');

        self::assertSame(1, DB::table('scoped_access_grants')
            ->where('customer_account_id', self::OWNER_PM)
            ->where('scope_kind', 'contract')
            ->where('scope_contract_id', self::CONTRACT)
            ->update(['status' => 'revoked', 'revoked_at' => now()]));

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->withHeader('Idempotency-Key', 'revoked-owner-sign-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])
            ->assertForbidden();

        $this->assertDatabaseMissing('contract_site_handover_commands', ['command_id' => 'revoked-owner-sign-1']);
        self::assertSame($signatureCount, DB::table('contract_site_handover_signatures')->where('handover_revision_id', $revisionId)->count());
        self::assertSame($auditCount, DB::table('contract_site_handover_audits')->where('record_id', $handoverId)->count());
        self::assertSame($outboxCount, DB::table('outbox_messages')->where('aggregate_id', $handoverId)->count());
        self::assertSame($contractRecordVersion, DB::table('contracts')->where('id', self::CONTRACT)->value('record_version'));
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);
    }

    public function test_resident_engineer_uploads_exact_contract_scoped_handover_attachment_idempotently(): void
    {
        Storage::fake('local');
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $handoverId = $this->withHeader('Idempotency-Key', 'attachment-handover-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated()->json('data.ref.record_id');

        $file = UploadedFile::fake()->createWithContent('site-condition-photo.txt', 'approved synthetic attachment bytes');
        $first = $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => $file,
        ], ['Idempotency-Key' => 'handover-attachment-001'])->assertCreated()
            ->assertJsonMissingPath('data.object_version_id')
            ->assertJsonMissingPath('data.checksum_sha256');
        $fileVersionId = $first->json('data.file_version_id');

        $this->assertDatabaseHas('controlled_file_versions', [
            'file_version_id' => $fileVersionId,
            'project_id' => self::PROJECT,
            'scope_contract_id' => self::CONTRACT,
            'owning_record_type' => 'site-handover',
            'owning_record_id' => $handoverId,
            'owning_business_version' => 1,
        ]);
        $this->assertDatabaseHas('contract_site_handover_attachments', [
            'handover_id' => $handoverId,
            'business_version' => 1,
            'file_version_id' => $fileVersionId,
        ]);
        $this->assertDatabaseHas('outbox_messages', [
            'aggregate_type' => 'contract.site-handover',
            'aggregate_id' => $handoverId,
            'event_type' => 'contracts.site-handover.attachment-added',
        ]);

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')->assertOk()
            ->assertJsonPath('data.handover.attachments.0.file_version_id', $fileVersionId)
            ->assertJsonPath('data.handover.attachments.0.filename', 'site-condition-photo.txt')
            ->assertJsonMissingPath('data.handover.attachments.0.object_version_id')
            ->assertJsonMissingPath('data.handover.attachments.0.checksum_sha256');

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('site-condition-photo.txt', 'approved synthetic attachment bytes'),
        ], ['Idempotency-Key' => 'handover-attachment-001'])->assertOk()
            ->assertJsonPath('data.file_version_id', $fileVersionId);
        $this->assertDatabaseCount('contract_site_handover_attachments', 1);
        $this->assertDatabaseCount('controlled_file_upload_receipts', 1);

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->withHeader('Idempotency-Key', 'handover-attachment-first-signature')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                'expected_handover_version' => 1,
            ])->assertCreated();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('late.txt', 'must be rejected'),
        ], ['Idempotency-Key' => 'handover-attachment-after-sign'])->assertStatus(409)
            ->assertJsonPath('error.code', 'HANDOVER_SIGNATURES_STARTED');

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->post('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/attachments', [
            'file' => UploadedFile::fake()->createWithContent('unauthorized.txt', 'not accepted'),
        ], ['Idempotency-Key' => 'handover-attachment-denied'])->assertForbidden();
        $this->assertDatabaseCount('contract_site_handover_attachments', 1);
    }

    public function test_correction_after_signature_creates_new_handover_version_and_requires_three_new_signatures(): void
    {
        $this->setUpAuthorities();
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $created = $this->withHeader('Idempotency-Key', 'handover-revision-create')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers', $this->handoverRequest())
            ->assertCreated();
        $handoverId = $created->json('data.ref.record_id');

        foreach ([self::OWNER_PM, self::CONTRACTOR_SM, self::RESIDENT_ENGINEER] as $index => $accountId) {
            Passport::actingAs($this->users[$accountId]);
            $signed = $this->withHeader('Idempotency-Key', 'handover-revision-sign-v1-'.($index + 1))
                ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                    'expected_handover_version' => 1,
                ])->assertCreated();
            if ($index === 2) {
                $signed->assertJsonPath('data.site_activation', 'Available');
            }
        }

        $revision = [
            'expected_contract_record_version' => (int) DB::table('contracts')->where('id', self::CONTRACT)->value('record_version'),
            'contract_business_version' => 2,
            'expected_handover_version' => 1,
            'effective_date' => '2026-10-29',
            'inspection_date' => '2026-10-28',
            'site_conditions' => 'Revised access and boundary inspection.',
            'constraints' => 'Updated north access permit requirement.',
            'observations' => 'Additional buried utility recorded.',
        ];
        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $revised = $this->withHeader('Idempotency-Key', 'handover-revision-command-1')
            ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:revise', $revision)
            ->assertCreated()
            ->assertJsonPath('data.ref.record_id', $handoverId)
            ->assertJsonPath('data.ref.business_version', 2)
            ->assertJsonPath('data.state', 'pending')
            ->assertJsonPath('data.site_activation', 'Locked')
            ->assertJsonPath('data.missing_roles', ['owner-project-manager', 'contractor-site-manager', 'execution-resident-engineer']);

        $this->assertDatabaseHas('contract_site_handover_revisions', [
            'handover_id' => $handoverId,
            'business_version' => 1,
            'observations' => 'Temporary fencing is in place.',
        ]);
        $this->assertDatabaseHas('contract_site_handover_signatures', [
            'handover_revision_id' => DB::table('contract_site_handover_revisions')->where('handover_id', $handoverId)->where('business_version', 1)->value('id'),
            'role_id' => 'owner-project-manager',
        ]);
        $this->assertDatabaseCount('contract_site_handover_signatures', 3);
        $this->assertDatabaseMissing('contract_site_handover_signatures', [
            'handover_revision_id' => DB::table('contract_site_handover_revisions')->where('handover_id', $handoverId)->where('business_version', 2)->value('id'),
        ]);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Locked']);

        Passport::actingAs($this->users[self::OWNER_PM]);
        $this->getJson('/api/v1/contracts/'.self::CONTRACT.'/site-handover')->assertOk()
            ->assertJsonPath('data.handover.business_version', 2)
            ->assertJsonPath('data.handover.observations', 'Additional buried utility recorded.')
            ->assertJsonCount(0, 'data.handover.signatures');

        Passport::actingAs($this->users[self::RESIDENT_ENGINEER]);
        $this->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:revise', $revision, [
            'Idempotency-Key' => 'handover-revision-command-1',
        ])->assertOk()->assertJsonPath('data.ref.business_version', 2);
        $this->assertDatabaseCount('contract_site_handover_revisions', 2);
        $this->assertDatabaseCount('contract_site_handover_signatures', 3);

        foreach ([self::OWNER_PM, self::CONTRACTOR_SM, self::RESIDENT_ENGINEER] as $index => $accountId) {
            Passport::actingAs($this->users[$accountId]);
            $signed = $this->withHeader('Idempotency-Key', 'handover-revision-sign-v2-'.($index + 1))
                ->postJson('/api/v1/contracts/'.self::CONTRACT.'/site-handovers/'.$handoverId.'/commands:sign', [
                    'expected_handover_version' => 2,
                ])->assertCreated();
            if ($index < 2) {
                $signed->assertJsonPath('data.site_activation', 'Locked');
            } else {
                $signed->assertJsonPath('data.site_activation', 'Available');
            }
        }
        $this->assertDatabaseCount('contract_site_handover_signatures', 6);
        $this->assertDatabaseHas('contracts', ['id' => self::CONTRACT, 'site_activation' => 'Available']);
    }

    /** @return array<string, int|string> */
    private function handoverRequest(): array
    {
        return [
            'expected_contract_record_version' => 1,
            'contract_business_version' => 2,
            'effective_date' => '2026-10-26',
            'inspection_date' => '2026-10-25',
            'site_conditions' => 'Access and boundary inspected.',
            'constraints' => 'North access requires a permit.',
            'observations' => 'Temporary fencing is in place.',
            'designated_owner_project_manager_id' => self::OWNER_PM,
            'designated_contractor_site_manager_id' => self::CONTRACTOR_SM,
        ];
    }

    /** @param list<string> $permissions */
    private function createAuthority(string $accountId, string $companyId, string $roleId, array $permissions): void
    {
        $user = User::factory()->create();
        $this->users[$accountId] = $user;
        CustomerAccount::query()->create([
            'id' => $accountId,
            'company_id' => $companyId,
            'label' => $roleId,
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => (string) str()->uuid(),
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $roleId,
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']],
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT,
            'scope_tender_id' => null,
            'scope_contract_id' => self::CONTRACT,
            'effective_from' => now()->subHour(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
        ]);
    }
}
