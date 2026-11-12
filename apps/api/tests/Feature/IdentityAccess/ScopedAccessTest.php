<?php

namespace Tests\Feature\IdentityAccess;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Authorisation\DenyingScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorization;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\DTOs\CreateCompany;
use App\Modules\IdentityAccess\DTOs\CreateCustomerAccount;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\RevokeScopedAccessGrant;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CompanyService;
use App\Modules\IdentityAccess\Services\CustomerAccountService;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use DomainException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Tests\TestCase;

class ScopedAccessTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY_A = '00000000-0000-4000-8000-000000000001';

    private const COMPANY_B = '00000000-0000-4000-8000-000000000002';

    private const ACCOUNT_A = '10000000-0000-4000-8000-000000000001';

    private const ACCOUNT_B = '10000000-0000-4000-8000-000000000002';

    private const PROJECT_A = '20000000-0000-4000-8000-000000000001';

    private const PROJECT_B = '20000000-0000-4000-8000-000000000002';

    private const CONTRACT_A = '22000000-0000-4000-8000-000000000001';

    private const CONTRACT_B = '22000000-0000-4000-8000-000000000002';

    private const TENDER_A = '21000000-0000-4000-8000-000000000001';

    private const TENDER_B = '21000000-0000-4000-8000-000000000002';

    private const NOW = '2026-10-25 10:00:00+03:00';

    private FakeConsultantAppointmentAccess $appointments;

    protected function setUp(): void
    {
        parent::setUp();

        $this->appointments = new FakeConsultantAppointmentAccess;
        $this->app->instance(ConsultantAppointmentAccess::class, $this->appointments);
        $this->app->instance(ScopedGrantMutationAuthorizer::class, new AllowingScopedGrantMutationAuthorizer);

        $companies = $this->app->make(CompanyService::class);
        $companies->create(new CreateCompany(self::COMPANY_A, 'Synthetic Consultant A', ['Consultant']));
        $companies->create(new CreateCompany(self::COMPANY_B, 'Synthetic Consultant B', ['Consultant']));

        $accounts = $this->app->make(CustomerAccountService::class);
        $accounts->create(new CreateCustomerAccount(self::ACCOUNT_A, self::COMPANY_A, 'Synthetic A Engineer'));
    }

    public function test_customer_account_cannot_be_registered_with_a_second_company(): void
    {
        // A change that removes the one-company membership check must fail this test.
        $this->expectException(DomainException::class);

        $this->app->make(CustomerAccountService::class)->create(
            new CreateCustomerAccount(self::ACCOUNT_A, self::COMPANY_B, 'Synthetic A Engineer'),
        );
    }

    public function test_company_rejects_unknown_and_duplicate_types(): void
    {
        // A company type outside the shared identity catalogue or repeated in the input must fail this test.
        foreach ([['Consultant', 'Consultant'], ['Consultant', 'Unrecognised']] as $types) {
            try {
                $this->app->make(CompanyService::class)->create(new CreateCompany(
                    sprintf('00000000-0000-0000-0000-0000000000%d', count($types)),
                    'Invalid company',
                    $types,
                ));
                $this->fail('Expected invalid company types to be rejected.');
            } catch (DomainException) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_scoped_grant_change_is_denied_without_current_mutation_authority(): void
    {
        // A service that trusts a caller-supplied actor ID without current authority must fail this test.
        $this->app->instance(ScopedGrantMutationAuthorizer::class, new DenyingScopedGrantMutationAuthorizer);
        $this->expectException(DomainException::class);

        $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000099',
            self::ACCOUNT_A,
            'company-account-administrator',
            ['company.account.read'],
            ScopedGrantScope::company(self::COMPANY_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));
    }

    public function test_issue_persists_explicit_design_context_and_restrictions(): void
    {
        $grant = $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000098',
            self::ACCOUNT_A,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            ['phase' => 'Design', 'designDisciplines' => ['mep']],
            ['recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));

        $this->assertSame(['phase' => 'Design', 'designDisciplines' => ['mep']], $grant->context);
        $this->assertSame(['recordStates' => ['ALL_RECORD_STATES']], $grant->restrictions);
        $persisted = ScopedAccessGrant::query()->findOrFail($grant->id);
        $this->assertSame($grant->context, $persisted->context);
        $this->assertSame($grant->restrictions, $persisted->restrictions);
    }

    public function test_scoped_action_requires_one_grant_to_match_context_and_restrictions(): void
    {
        $grants = $this->app->make(ScopedAccessGrantService::class);
        $grants->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000097',
            self::ACCOUNT_A,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            ['phase' => 'Design', 'designDisciplines' => ['mep']],
            ['recordStates' => ['DRAFT']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));
        $grants->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000096',
            self::ACCOUNT_A,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            ['phase' => 'Design', 'designDisciplines' => ['architectural']],
            ['recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));
        $policy = $this->app->make(ScopedAccessPolicy::class);

        $permitted = new ScopedAccessRequest(
            customerAccountId: self::ACCOUNT_A,
            permissionId: 'design.workspace.read',
            scope: ScopedGrantScope::project(self::PROJECT_A),
            appointmentRequirement: AppointmentRequirement::None,
            at: Carbon::parse(self::NOW),
            phase: 'Design',
            designDisciplines: ['mep'],
            recordState: 'DRAFT',
        );
        $this->assertTrue($policy->allows($permitted));
        $this->assertFalse($policy->allows(new ScopedAccessRequest(
            customerAccountId: self::ACCOUNT_A,
            permissionId: 'design.workspace.read',
            scope: ScopedGrantScope::project(self::PROJECT_A),
            appointmentRequirement: AppointmentRequirement::None,
            at: Carbon::parse(self::NOW),
            phase: 'Design',
            designDisciplines: ['mep'],
            recordState: 'APPROVED',
        )));
        $this->assertFalse($policy->allows(new ScopedAccessRequest(
            customerAccountId: self::ACCOUNT_A,
            permissionId: 'design.workspace.read',
            scope: ScopedGrantScope::project(self::PROJECT_A),
            appointmentRequirement: AppointmentRequirement::None,
            at: Carbon::parse(self::NOW),
            phase: 'Design',
            designDisciplines: ['mep', 'architectural'],
            recordState: 'DRAFT',
        )));
    }

    public function test_issue_accepts_v3_context_without_key_order_dependency_and_rejects_malformed_values(): void
    {
        $grant = $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000095',
            self::ACCOUNT_A,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            ['designDisciplines' => ['mep'], 'phase' => 'Design'],
            ['recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));

        $this->assertSame(['designDisciplines' => ['mep'], 'phase' => 'Design'], $grant->context);

        foreach ([
            [['phase' => 'Design', 'designDisciplines' => ['unknown']], ['recordStates' => ['ALL_RECORD_STATES']]],
            [['phase' => 'Design', 'designDisciplines' => ['mep', ['architectural']]], ['recordStates' => ['ALL_RECORD_STATES']]],
            [['phase' => 'Design', 'designDisciplines' => ['mep']], ['unexpected' => ['ALL_RECORD_STATES']]],
            [[], ['phases' => ['Design'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['DRAFT', ['APPROVED']]]],
        ] as [$context, $restrictions]) {
            try {
                $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
                    (string) Str::uuid(),
                    self::ACCOUNT_A,
                    'design-discipline-engineer',
                    ['design.workspace.read'],
                    ScopedGrantScope::project(self::PROJECT_A),
                    Carbon::parse('2026-10-01 00:00:00+03:00'),
                    Carbon::parse('2026-12-31 23:59:00+03:00'),
                    self::ACCOUNT_A,
                    $context,
                    $restrictions,
                    'Synthetic test grant reason',
                    '192.0.2.10',
                ));
                $this->fail('Malformed scope restrictions must be rejected.');
            } catch (DomainException) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_policy_fails_closed_for_corrupted_stored_v3_grant_context(): void
    {
        $grant = $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000094',
            self::ACCOUNT_A,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            ['phase' => 'Design', 'designDisciplines' => ['mep']],
            ['recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));
        $grant->context = ['phase' => 'Design', 'designDisciplines' => ['unknown']];
        $grant->save();

        $this->assertFalse($this->app->make(ScopedAccessPolicy::class)->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'design.workspace.read',
            ScopedGrantScope::project(self::PROJECT_A),
            AppointmentRequirement::None,
            Carbon::parse(self::NOW),
            phase: 'Design',
            designDisciplines: ['unknown'],
            recordState: 'draft',
        )));
    }

    public function test_policy_fails_closed_for_corrupted_stored_scope_and_permission_tuple(): void
    {
        $grant = $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000093',
            self::ACCOUNT_A,
            'project-reader',
            ['project.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));
        $request = new ScopedAccessRequest(
            self::ACCOUNT_A,
            'project.read',
            ScopedGrantScope::project(self::PROJECT_A),
            AppointmentRequirement::None,
            Carbon::parse(self::NOW),
        );
        $policy = $this->app->make(ScopedAccessPolicy::class);

        $grant->permission_ids = 'corrupt';
        $grant->save();
        $this->assertFalse($policy->allows($request));

        $grant->permission_ids = ['project.read'];
        $grant->scope_kind = 'unsupported';
        $grant->save();
        $this->assertFalse($policy->allows($request));
    }

    public function test_policy_fails_closed_when_project_grant_contains_other_scope_ids(): void
    {
        $grant = $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000092',
            self::ACCOUNT_A,
            'project-reader',
            ['project.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));
        $request = new ScopedAccessRequest(
            self::ACCOUNT_A,
            'project.read',
            ScopedGrantScope::project(self::PROJECT_A),
            AppointmentRequirement::None,
            Carbon::parse(self::NOW),
        );
        $policy = $this->app->make(ScopedAccessPolicy::class);

        $grant->scope_tender_id = self::TENDER_A;
        $grant->save();
        self::assertFalse($policy->allows($request));

        $grant->scope_tender_id = null;
        $grant->scope_contract_id = self::CONTRACT_A;
        $grant->save();
        self::assertFalse($policy->allows($request));
    }

    public function test_company_scoped_grant_allows_only_its_customer_company(): void
    {
        // A policy that ignores the grant/company scope must fail this test.
        $grants = $this->app->make(ScopedAccessGrantService::class);
        $policy = $this->app->make(ScopedAccessPolicy::class);

        $grants->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000001',
            self::ACCOUNT_A,
            'company-account-administrator',
            ['company.account.read'],
            ScopedGrantScope::company(self::COMPANY_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));

        $this->assertTrue($policy->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'company.account.read',
            ScopedGrantScope::company(self::COMPANY_A),
            AppointmentRequirement::None,
            Carbon::parse(self::NOW),
        )));
        $this->assertFalse($policy->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'company.account.read',
            ScopedGrantScope::company(self::COMPANY_B),
            AppointmentRequirement::None,
            Carbon::parse(self::NOW),
        )));
    }

    public function test_design_grant_requires_an_effective_appointment_for_its_exact_project(): void
    {
        // A policy that accepts a consultant grant without a matching Design appointment must fail this test.
        $this->appointments->allowDesign(self::COMPANY_A, self::PROJECT_A, 'design-discipline-engineer');

        $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000002',
            self::ACCOUNT_A,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));

        $policy = $this->app->make(ScopedAccessPolicy::class);

        $this->assertTrue($policy->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'design.workspace.read',
            ScopedGrantScope::project(self::PROJECT_A),
            AppointmentRequirement::Design,
            Carbon::parse(self::NOW),
        )));
        $this->assertFalse($policy->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'design.workspace.read',
            ScopedGrantScope::project(self::PROJECT_B),
            AppointmentRequirement::Design,
            Carbon::parse(self::NOW),
        )));
    }

    public function test_a_nonappointed_grant_does_not_mask_a_later_grant_with_a_valid_design_appointment(): void
    {
        // Returning false for the first matching grant must not bypass an independently valid later grant.
        $this->appointments->allowDesign(self::COMPANY_A, self::PROJECT_A, 'design-project-director');
        $grants = $this->app->make(ScopedAccessGrantService::class);

        $grants->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000004',
            self::ACCOUNT_A,
            'design-discipline-engineer',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));
        $grants->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000005',
            self::ACCOUNT_A,
            'design-project-director',
            ['design.workspace.read'],
            ScopedGrantScope::project(self::PROJECT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));

        $this->assertTrue($this->app->make(ScopedAccessPolicy::class)->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'design.workspace.read',
            ScopedGrantScope::project(self::PROJECT_A),
            AppointmentRequirement::Design,
            Carbon::parse(self::NOW),
        )));
    }

    public function test_tender_grant_allows_only_its_exact_project_and_tender_scope(): void
    {
        // An omitted tender ID or a cross-tender match must fail this test.
        $this->app->make(ScopedAccessGrantService::class)->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000006',
            self::ACCOUNT_A,
            'tender-committee-member',
            ['tender.read'],
            ScopedGrantScope::tender(self::PROJECT_A, self::TENDER_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));

        $this->assertDatabaseHas('scoped_access_grants', [
            'scope_kind' => 'tender',
            'scope_project_id' => self::PROJECT_A,
            'scope_tender_id' => self::TENDER_A,
        ]);

        $policy = $this->app->make(ScopedAccessPolicy::class);

        $this->assertTrue($policy->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'tender.read',
            ScopedGrantScope::tender(self::PROJECT_A, self::TENDER_A),
            AppointmentRequirement::None,
            Carbon::parse(self::NOW),
        )));
        $this->assertFalse($policy->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'tender.read',
            ScopedGrantScope::tender(self::PROJECT_A, self::TENDER_B),
            AppointmentRequirement::None,
            Carbon::parse(self::NOW),
        )));
    }

    public function test_execution_grant_does_not_cross_contract_scope_and_revocation_is_immediate(): void
    {
        // A policy that ignores contract scope or revoked status must fail this test.
        $this->appointments->allowExecution(self::COMPANY_A, self::PROJECT_A, self::CONTRACT_A);
        $grants = $this->app->make(ScopedAccessGrantService::class);
        $grant = $grants->issue(new IssueScopedAccessGrant(
            '30000000-0000-4000-8000-000000000003',
            self::ACCOUNT_A,
            'execution-resident-engineer',
            ['contract.read'],
            ScopedGrantScope::contract(self::PROJECT_A, self::CONTRACT_A),
            Carbon::parse('2026-10-01 00:00:00+03:00'),
            Carbon::parse('2026-12-31 23:59:00+03:00'),
            self::ACCOUNT_A,
            [],
            ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'Synthetic test grant reason',
            '192.0.2.10',
        ));

        $policy = $this->app->make(ScopedAccessPolicy::class);
        $permitted = new ScopedAccessRequest(
            self::ACCOUNT_A,
            'contract.read',
            ScopedGrantScope::contract(self::PROJECT_A, self::CONTRACT_A),
            AppointmentRequirement::Execution,
            Carbon::parse(self::NOW),
        );

        $this->assertTrue($policy->allows($permitted));
        $this->assertFalse($policy->allows(new ScopedAccessRequest(
            self::ACCOUNT_A,
            'contract.read',
            ScopedGrantScope::contract(self::PROJECT_A, self::CONTRACT_B),
            AppointmentRequirement::Execution,
            Carbon::parse(self::NOW),
        )));

        $grants->revoke(new RevokeScopedAccessGrant($grant->id, self::ACCOUNT_A, $grant->record_version, 'Synthetic test revocation reason', '192.0.2.10'));

        $this->assertFalse($policy->allows($permitted));
        $this->assertDatabaseHas('scoped_access_grants', ['id' => $grant->id, 'status' => 'revoked']);
        $this->assertDatabaseCount('identity_access_audits', 2);
        $this->assertDatabaseCount('outbox_messages', 2);
        $this->assertDatabaseHas('outbox_messages', [
            'aggregate_id' => $grant->id,
            'event_type' => 'identity.access-grant.revoked',
        ]);
    }
}

final class FakeConsultantAppointmentAccess implements ConsultantAppointmentAccess
{
    /** @var array<string, true> */
    private array $design = [];

    /** @var array<string, true> */
    private array $execution = [];

    public function allowDesign(string $companyId, string $projectId, string $roleId): void
    {
        $this->design[implode(':', [$companyId, $projectId, $roleId])] = true;
    }

    public function allowExecution(string $companyId, string $projectId, string $contractId): void
    {
        $this->execution[implode(':', [$companyId, $projectId, $contractId])] = true;
    }

    public function hasEffectiveDesignAppointment(string $companyId, string $projectId, string $roleId, Carbon $at): bool
    {
        return isset($this->design[implode(':', [$companyId, $projectId, $roleId])]);
    }

    public function hasEffectiveExecutionAppointment(string $companyId, string $projectId, string $contractId, Carbon $at): bool
    {
        return isset($this->execution[implode(':', [$companyId, $projectId, $contractId])]);
    }
}

final class AllowingScopedGrantMutationAuthorizer implements ScopedGrantMutationAuthorizer
{
    public function authorizeIssue(IssueScopedAccessGrant $command): ?ScopedGrantMutationAuthorization
    {
        return $this->authorization();
    }

    public function authorizeManageExistingGrant(string $actorCustomerAccountId, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        return $this->authorization();
    }

    public function authorizeNarrow(NarrowScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        return $this->authorization();
    }

    public function authorizeRevoke(RevokeScopedAccessGrant $command, ScopedAccessGrant $grant): ?ScopedGrantMutationAuthorization
    {
        return $this->authorization();
    }

    private function authorization(): ScopedGrantMutationAuthorization
    {
        return new ScopedGrantMutationAuthorization(
            'synthetic-test-delegation',
            1,
            '40000000-0000-4000-8000-000000000001',
            'owner-administrator',
            self::now()->subYear(),
            self::now()->addYear(),
            ['company.account.read', 'design.workspace.read', 'project.read', 'identity.grant.issue', 'contract.read', 'tender.bid.prepare'],
        );
    }

    private static function now(): Carbon
    {
        return Carbon::now();
    }
}
