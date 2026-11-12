<?php

namespace Tests\Feature\Projects;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Projects\Services\SetProjectRegionalSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use Symfony\Component\Intl\Currencies;
use Tests\TestCase;

final class ProjectUiLocaleTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const PROJECT_ID = '71000000-0000-0000-0000-000000000001';

    private const OWNER_COMPANY_ID = '51000000-0000-0000-0000-000000000001';

    private const OWNER_ACCOUNT_ID = '61000000-0000-0000-0000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();
        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-project-locale-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
        $this->createCompany(self::OWNER_COMPANY_ID, 'Owner Company');
        $this->createProject();
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);
        parent::tearDown();
    }

    public function test_owner_can_set_project_locale_atomically_without_changing_regional_settings(): void
    {
        $user = $this->mappedUser(self::OWNER_COMPANY_ID, self::OWNER_ACCOUNT_ID);
        $this->grant(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-ceo', ['project.read', 'project.settings.manage']);
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertOk()
            ->assertJsonPath('data.settings.ui_locale', null)
            ->assertJsonPath('data.settings.can_manage', true);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', [
            'expected_settings_version' => 1,
            'ui_locale' => 'ar',
        ])->assertOk()
            ->assertJsonPath('data.settings_version', 2)
            ->assertJsonPath('data.ui_locale', 'ar');
        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertOk()
            ->assertJsonPath('data.settings.ui_locale', 'ar')
            ->assertJsonPath('data.settings.timezone', 'Africa/Cairo')
            ->assertJsonPath('data.settings.currency', 'EGP');

        $project = Project::query()->findOrFail(self::PROJECT_ID);
        self::assertSame('ar', $project->ui_locale);
        self::assertSame(2, (int) $project->settings_version);
        self::assertSame('fixture-active', $project->status);
        self::assertSame('Africa/Cairo', $project->timezone);
        self::assertSame('EGP', $project->currency);
        self::assertSame(1, DB::table('project_settings_audits')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'project.settings.locale.changed')->count());
        self::assertSame('owner-ceo', DB::table('project_settings_audits')->value('role_reference'));
    }

    public function test_stale_version_non_owner_cross_company_and_guessed_project_are_denied_without_writes(): void
    {
        $owner = $this->mappedUser(self::OWNER_COMPANY_ID, self::OWNER_ACCOUNT_ID);
        $this->grant(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-ceo', ['project.settings.manage']);
        Passport::actingAs($owner);
        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', ['expected_settings_version' => 2, 'ui_locale' => 'ar'])->assertStatus(409);
        $this->putJson('/api/v1/projects/71000000-0000-0000-0000-000000000099/settings/locale', ['expected_settings_version' => 1, 'ui_locale' => 'ar'])->assertNotFound();

        $nonOwner = $this->mappedUser(self::OWNER_COMPANY_ID, '61000000-0000-0000-0000-000000000002');
        $this->grant('61000000-0000-0000-0000-000000000002', self::OWNER_COMPANY_ID, 'owner-technical-reviewer', ['project.settings.manage'], '81000000-0000-0000-0000-000000000002');
        Passport::actingAs($nonOwner);
        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', ['expected_settings_version' => 1, 'ui_locale' => 'ar'])->assertForbidden();

        $this->createCompany('51000000-0000-0000-0000-000000000002', 'Foreign Company');
        $foreign = $this->mappedUser('51000000-0000-0000-0000-000000000002', '61000000-0000-0000-0000-000000000003');
        $this->grant('61000000-0000-0000-0000-000000000003', '51000000-0000-0000-0000-000000000002', 'owner-ceo', ['project.settings.manage'], '81000000-0000-0000-0000-000000000003');
        Passport::actingAs($foreign);
        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', ['expected_settings_version' => 1, 'ui_locale' => 'ar'])->assertForbidden();

        self::assertSame(1, (int) Project::query()->findOrFail(self::PROJECT_ID)->settings_version);
        self::assertSame(0, DB::table('project_settings_audits')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('event_type', 'project.settings.locale.changed')->count());
    }

    public function test_owner_can_set_or_clear_nullable_regional_settings_without_changing_canonical_project_data(): void
    {
        Project::query()->whereKey(self::PROJECT_ID)->update(['country' => 'EG']);
        $user = $this->mappedUser(self::OWNER_COMPANY_ID, self::OWNER_ACCOUNT_ID);
        $this->grant(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-ceo', ['project.settings.manage']);
        Passport::actingAs($user);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/regional', [
            'expected_settings_version' => 1,
            'timezone' => null,
            'currency' => null,
            'country' => null,
        ])->assertOk()
            ->assertJsonPath('data.settings_version', 2)
            ->assertJsonPath('data.timezone', null)
            ->assertJsonPath('data.currency', null)
            ->assertJsonPath('data.country', null);

        $project = Project::query()->findOrFail(self::PROJECT_ID);
        self::assertNull($project->timezone);
        self::assertNull($project->currency);
        self::assertNull($project->country);
        self::assertSame(self::PROJECT_ID, $project->id);
        self::assertSame('fixture-active', $project->status);
        self::assertSame(3, (int) $project->record_version);
        self::assertSame(2, (int) $project->settings_version);
        self::assertSame(1, DB::table('project_settings_audits')->where('action', 'project.settings.regional.changed')->count());
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'project.settings.regional.changed')->count());
        self::assertSame('Africa/Cairo', DB::table('project_settings_audits')->value('timezone_before'));
        self::assertSame('EGP', DB::table('project_settings_audits')->value('currency_before'));
        self::assertSame('EG', DB::table('project_settings_audits')->value('country_before'));
        self::assertNull(DB::table('project_settings_audits')->value('country_after'));
    }

    public function test_regional_settings_reject_invalid_values_and_stale_or_non_owner_commands_without_writes(): void
    {
        $owner = $this->mappedUser(self::OWNER_COMPANY_ID, self::OWNER_ACCOUNT_ID);
        $this->grant(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-ceo', ['project.settings.manage']);
        Passport::actingAs($owner);
        $path = '/api/v1/projects/'.self::PROJECT_ID.'/settings/regional';
        $this->putJson($path, ['expected_settings_version' => 1, 'timezone' => 'Not/AZone', 'currency' => 'EGP', 'country' => null])->assertUnprocessable();
        $this->putJson($path, ['expected_settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'egp', 'country' => null])->assertUnprocessable();
        $this->putJson($path, ['expected_settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'country' => 'ZZ'])->assertUnprocessable();
        $this->putJson($path, ['expected_settings_version' => 2, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'country' => null])->assertStatus(409);

        $nonOwner = $this->mappedUser(self::OWNER_COMPANY_ID, '61000000-0000-0000-0000-000000000002');
        $this->grant('61000000-0000-0000-0000-000000000002', self::OWNER_COMPANY_ID, 'owner-technical-reviewer', ['project.settings.manage'], '81000000-0000-0000-0000-000000000002');
        Passport::actingAs($nonOwner);
        $this->putJson($path, ['expected_settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'country' => null])->assertForbidden();

        $project = Project::query()->findOrFail(self::PROJECT_ID);
        self::assertSame('Africa/Cairo', $project->timezone);
        self::assertSame('EGP', $project->currency);
        self::assertSame(1, (int) $project->settings_version);
        self::assertSame(0, DB::table('project_settings_audits')->where('action', 'project.settings.regional.changed')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('event_type', 'project.settings.regional.changed')->count());
    }

    public function test_regional_settings_accept_supported_iso_4217_and_iso_3166_codes(): void
    {
        $user = $this->mappedUser(self::OWNER_COMPANY_ID, self::OWNER_ACCOUNT_ID);
        $this->grant(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-ceo', ['project.settings.manage']);
        Passport::actingAs($user);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/regional', [
            'expected_settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'XCG',
            'country' => 'EG',
        ])->assertOk()
            ->assertJsonPath('data.settings_version', 2)
            ->assertJsonPath('data.currency', 'XCG')
            ->assertJsonPath('data.country', 'EG');

        self::assertSame('XCG', Project::query()->findOrFail(self::PROJECT_ID)->currency);
        self::assertSame('EG', Project::query()->findOrFail(self::PROJECT_ID)->country);
        self::assertSame(1, DB::table('project_settings_audits')->where('action', 'project.settings.regional.changed')->count());
        self::assertNull(DB::table('project_settings_audits')->value('country_before'));
        self::assertSame('EG', DB::table('project_settings_audits')->value('country_after'));
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'project.settings.regional.changed')->count());
    }

    public function test_currency_validation_accepts_the_installed_intl_catalog_and_rejects_unknown_codes(): void
    {
        foreach (array_keys(Currencies::getNames('en')) as $currencyCode) {
            self::assertTrue(SetProjectRegionalSettings::validCurrency($currencyCode), $currencyCode);
        }

        self::assertFalse(SetProjectRegionalSettings::validCurrency('ZZZ'));
        self::assertFalse(SetProjectRegionalSettings::validCurrency('egp'));
        self::assertTrue(SetProjectRegionalSettings::validCurrency(null));
    }

    public function test_unsupported_locale_is_rejected_and_null_can_restore_user_fallback(): void
    {
        $user = $this->mappedUser(self::OWNER_COMPANY_ID, self::OWNER_ACCOUNT_ID);
        $this->grant(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-project-manager', ['project.settings.manage']);
        Passport::actingAs($user);
        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', ['expected_settings_version' => 1, 'ui_locale' => 'fr'])->assertUnprocessable();
        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', ['expected_settings_version' => 1, 'ui_locale' => 'en'])->assertOk();
        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', ['expected_settings_version' => 2, 'ui_locale' => null])->assertOk();
        self::assertNull(Project::query()->findOrFail(self::PROJECT_ID)->ui_locale);
        self::assertSame(3, (int) Project::query()->findOrFail(self::PROJECT_ID)->settings_version);
        self::assertSame(2, DB::table('project_settings_audits')->count());
    }

    public function test_revoked_current_grant_cannot_change_project_locale(): void
    {
        $user = $this->mappedUser(self::OWNER_COMPANY_ID, self::OWNER_ACCOUNT_ID);
        $this->grant(self::OWNER_ACCOUNT_ID, self::OWNER_COMPANY_ID, 'owner-ceo', ['project.settings.manage']);
        ScopedAccessGrant::query()->whereKey('81000000-0000-0000-0000-000000000001')->update(['status' => 'revoked', 'revoked_at' => now()]);
        Passport::actingAs($user);

        $this->putJson('/api/v1/projects/'.self::PROJECT_ID.'/settings/locale', ['expected_settings_version' => 1, 'ui_locale' => 'ar'])->assertForbidden();
        self::assertSame(1, (int) Project::query()->findOrFail(self::PROJECT_ID)->settings_version);
        self::assertSame(0, DB::table('project_settings_audits')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('event_type', 'project.settings.locale.changed')->count());
    }

    private function createCompany(string $id, string $label): void
    {
        Company::query()->create(['id' => $id, 'label' => $label, 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
    }

    private function createProject(): void
    {
        $creator = User::factory()->create();
        Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Clinic',
            'owner_company_id' => self::OWNER_COMPANY_ID,
            'creator_customer_user_id' => $creator->id,
            'status' => 'fixture-active',
            'record_version' => 3,
            'business_revision' => 2,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'country' => null,
            'settings_source_refs' => ['fixture:regional:v1'],
            'country' => null,
        ]);
    }

    private function mappedUser(string $companyId, string $accountId): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => 'Synthetic account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);

        return $user;
    }

    /** @param list<string> $permissions */
    private function grant(string $accountId, string $companyId, string $role, array $permissions, string $grantId = '81000000-0000-0000-0000-000000000001'): void
    {
        ScopedAccessGrant::query()->create([
            'id' => $grantId,
            'customer_account_id' => $accountId,
            'company_id' => $companyId,
            'role_id' => $role,
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => $accountId,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);
    }
}
