<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Projects\Models\Project;
use App\Modules\Tender\Models\TenderPrequalificationConfiguration;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use LogicException;
use Tests\TestCase;

final class TenderPrequalificationConfigurationTest extends TestCase
{
    use RefreshDatabase;

    public function test_configuration_persists_two_owner_set_deadlines_and_fixed_required_evidence_kinds(): void
    {
        $owner = Company::query()->create(['id' => '55000000-0000-0000-0000-000000000001', 'label' => 'Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        $user = User::factory()->create();
        $account = CustomerAccount::query()->create(['id' => '65000000-0000-0000-0000-000000000001', 'company_id' => $owner->id, 'label' => 'Owner representative', 'status' => 'active', 'record_version' => 1]);
        $project = Project::query()->create([
            'id' => '75000000-0000-0000-0000-000000000001',
            'label' => 'Tender project',
            'owner_company_id' => $owner->id,
            'creator_customer_user_id' => $user->id,
            'status' => 'active',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:tender-prequalification-config:v1'],
        ]);
        DB::table('tender_packages')->insert([
            'id' => '87000000-0000-0000-0000-000000000001', 'project_id' => $project->id,
            'owner_company_id' => $owner->id, 'package_number' => 'TND-TEST-001', 'scope_kind' => 'full_project',
            'section_refs' => json_encode([], JSON_THROW_ON_ERROR), 'state' => 'published', 'business_version' => 1,
            'record_version' => 1, 'published_by_customer_account_id' => $account->id,
            'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'publish-test-001',
            'command_fingerprint' => hash('sha256', 'publish-test-001'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);

        $configuration = TenderPrequalificationConfiguration::query()->create([
            'tender_package_id' => '87000000-0000-0000-0000-000000000001',
            'initial_deadline' => '2026-11-01 10:00:00',
            'resubmission_deadline' => '2026-11-03 10:00:00',
            'configured_by_customer_account_id' => $account->id,
            'created_at' => now(),
        ]);

        self::assertSame('87000000-0000-0000-0000-000000000001', $configuration->tender_package_id);
        self::assertSame('2026-11-01 10:00:00', $configuration->initial_deadline->format('Y-m-d H:i:s'));
        self::assertSame('87000000-0000-0000-0000-000000000001', $configuration->tenderPackage->getKey());
        self::assertSame(2, TenderPrequalificationConfiguration::MAX_ATTEMPTS);
        self::assertSame([
            'companyRegistration', 'projectHistory', 'employeeCount', 'equipment',
            'financialStatements', 'solvencyLetter', 'bidBond',
        ], TenderPrequalificationConfiguration::requiredEvidenceKindsFor(true));
        self::assertSame([
            'companyRegistration', 'projectHistory', 'employeeCount', 'equipment',
            'financialStatements', 'solvencyLetter',
        ], TenderPrequalificationConfiguration::requiredEvidenceKindsFor(false));
        $this->assertDatabaseHas('tender_prequalification_configurations', [
            'tender_package_id' => $configuration->tender_package_id,
            'configured_by_customer_account_id' => $account->id,
        ]);

        $this->expectException(LogicException::class);
        $configuration->initial_deadline = CarbonImmutable::parse('2026-11-02 10:00:00');
        $configuration->save();
    }
}
