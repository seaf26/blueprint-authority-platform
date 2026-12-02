<?php

namespace Tests\Feature\Projects;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class ProjectCreationTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY_ID = '51000000-0000-0000-0000-000000000081';

    private const ACCOUNT_ID = '61000000-0000-0000-0000-000000000081';

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::COMPANY_ID, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
    }

    public function test_owner_creates_a_non_operational_project_atomically_and_exact_retry_replays(): void
    {
        $user = $this->ownerWithGrant();
        Passport::actingAs($user);
        $path = '/api/v1/projects';

        $created = $this->postJson($path, ['label' => '  Synthetic clinic  '], ['Idempotency-Key' => 'project-create-001'])
            ->assertCreated()
            ->assertJsonPath('data.label', 'Synthetic clinic')
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.record_version', 1)
            ->assertJsonPath('data.business_revision', 1)
            ->assertJsonPath('data.settings_version', 1)
            ->assertJsonPath('data.settings.ui_locale', null)
            ->assertJsonPath('data.settings.timezone', null)
            ->assertJsonPath('data.settings.currency', null)
            ->assertJsonPath('data.settings.country', null)
            ->assertJsonPath('data.settings.source_refs', []);
        $projectId = (string) $created->json('data.id');

        $this->postJson($path, ['label' => 'Synthetic clinic'], ['Idempotency-Key' => 'project-create-001'])
            ->assertOk()->assertJsonPath('data.id', $projectId);
        $this->postJson($path, ['label' => 'Different label'], ['Idempotency-Key' => 'project-create-001'])
            ->assertStatus(409);

        self::assertSame(1, Project::query()->whereKey($projectId)->count());
        self::assertSame(1, DB::table('project_creation_audits')->where('project_id', $projectId)->count());
        self::assertSame(1, DB::table('project_creation_commands')->where('project_id', $projectId)->count());
        self::assertSame(1, DB::table('outbox_messages')->where('event_type', 'project.created')->where('aggregate_id', $projectId)->count());
        // Owner decision 2026-12-02: the creator can work on the new project straight away.
        $creatorGrant = ScopedAccessGrant::query()->where('scope_project_id', $projectId)->sole();
        self::assertSame(self::ACCOUNT_ID, $creatorGrant->customer_account_id);
        self::assertSame('owner-ceo', $creatorGrant->role_id);
        self::assertSame('project', $creatorGrant->scope_kind);
        self::assertContains('project.read', $creatorGrant->permission_ids);
        self::assertNotContains('project.create', $creatorGrant->permission_ids);
        self::assertTrue($creatorGrant->effective_until->equalTo(ScopedAccessGrant::query()->findOrFail('81000000-0000-0000-0000-000000000081')->effective_until));
        self::assertSame(1, DB::table('scoped_access_grant_histories')->where('scoped_access_grant_id', $creatorGrant->id)->where('change', 'issued')->count());
        $this->getJson('/api/v1/projects')->assertOk()->assertJsonPath('data.0.id', $projectId)->assertJsonPath('data.0.label', 'Synthetic clinic');
        self::assertSame([], Project::query()->findOrFail($projectId)->settings_source_refs);
    }

    public function test_project_creation_rejects_missing_authority_and_body_supplied_scope_without_writes(): void
    {
        $user = $this->ownerWithGrant(['project.read']);
        Passport::actingAs($user);
        $this->postJson('/api/v1/projects', ['label' => 'Synthetic clinic'], ['Idempotency-Key' => 'project-create-denied'])->assertForbidden();
        $this->postJson('/api/v1/projects', ['label' => 'Synthetic clinic', 'owner_company_id' => self::COMPANY_ID], ['Idempotency-Key' => 'project-create-scope'])->assertUnprocessable();
        $this->postJson('/api/v1/projects', ['label' => '   '], ['Idempotency-Key' => 'project-create-blank'])->assertUnprocessable();

        self::assertSame(0, Project::query()->count());
        self::assertSame(0, DB::table('project_creation_audits')->count());
        self::assertSame(0, DB::table('project_creation_commands')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('event_type', 'project.created')->count());
    }

    public function test_owner_can_set_optional_regional_settings_during_creation_and_retry_fingerprint_includes_them(): void
    {
        $user = $this->ownerWithGrant();
        Passport::actingAs($user);
        $input = ['label' => 'Synthetic regional project', 'ui_locale' => 'ar', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'country' => 'EG'];

        $created = $this->postJson('/api/v1/projects', $input, ['Idempotency-Key' => 'project-create-regional-001'])
            ->assertCreated()
            ->assertJsonPath('data.settings.ui_locale', 'ar')
            ->assertJsonPath('data.settings.timezone', 'Africa/Cairo')
            ->assertJsonPath('data.settings.currency', 'EGP')
            ->assertJsonPath('data.settings.country', 'EG');
        $projectId = (string) $created->json('data.id');
        self::assertSame('ar', Project::query()->findOrFail($projectId)->ui_locale);
        self::assertSame('Africa/Cairo', Project::query()->findOrFail($projectId)->timezone);
        self::assertSame('EGP', Project::query()->findOrFail($projectId)->currency);
        self::assertSame('EG', Project::query()->findOrFail($projectId)->country);
        $audit = DB::table('project_creation_audits')->where('project_id', $projectId)->first();
        $auditSettings = json_decode((string) $audit->settings, true, 512, JSON_THROW_ON_ERROR);
        $expectedAuditSettings = ['ui_locale' => 'ar', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'country' => 'EG'];
        ksort($auditSettings);
        ksort($expectedAuditSettings);
        self::assertSame($expectedAuditSettings, $auditSettings);
        $event = DB::table('outbox_messages')->where('event_type', 'project.created')->where('aggregate_id', $projectId)->first();
        self::assertSame('ar', json_decode((string) $event->payload, true, 512, JSON_THROW_ON_ERROR)['settings']['ui_locale']);

        $this->postJson('/api/v1/projects', $input, ['Idempotency-Key' => 'project-create-regional-001'])
            ->assertOk()->assertJsonPath('data.id', $projectId);
        $this->postJson('/api/v1/projects', [...$input, 'currency' => 'USD'], ['Idempotency-Key' => 'project-create-regional-001'])
            ->assertStatus(409);
    }

    public function test_project_creation_rejects_invalid_optional_regional_settings_without_writes(): void
    {
        $user = $this->ownerWithGrant();
        Passport::actingAs($user);
        foreach ([
            ['ui_locale' => 'fr'],
            ['timezone' => 'Mars/Olympus'],
            ['currency' => 'EG'],
            ['currency' => 123],
            ['country' => 'ZZ'],
            ['country' => 123],
        ] as $index => $settings) {
            $response = $this->postJson('/api/v1/projects', ['label' => 'Invalid settings project', ...$settings], ['Idempotency-Key' => 'project-create-invalid-'.($index + 1)])
                ->assertUnprocessable();
            $response->assertJsonPath('error.code', $settings === ['country' => 'ZZ'] ? 'INVALID_COUNTRY' : 'INVALID_REQUEST');
        }
        self::assertSame(0, Project::query()->count());
        self::assertSame(0, DB::table('project_creation_audits')->count());
        self::assertSame(0, DB::table('project_creation_commands')->count());
        self::assertSame(0, DB::table('outbox_messages')->where('event_type', 'project.created')->count());
    }

    /** @param list<string> $permissions */
    private function ownerWithGrant(array $permissions = ['project.create']): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::ACCOUNT_ID, 'company_id' => self::COMPANY_ID, 'label' => 'Synthetic owner', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::ACCOUNT_ID, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => '81000000-0000-0000-0000-000000000081',
            'customer_account_id' => self::ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'role_id' => 'owner-ceo',
            'permission_ids' => $permissions,
            'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company',
            'scope_company_id' => self::COMPANY_ID,
            'scope_project_id' => null,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);

        return $user;
    }
}
