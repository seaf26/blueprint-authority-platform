<?php

namespace Tests\Feature\Projects;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationLister;
use App\Modules\ProjectNotifications\Http\Controllers\StreamProjectNotificationsController;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Laravel\Passport\Passport;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Tests\TestCase;

final class ProjectReadRuntimeTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const COMPANY_ID = '50000000-0000-0000-0000-000000000001';

    private const CUSTOMER_ACCOUNT_ID = '60000000-0000-0000-0000-000000000001';

    private const PROJECT_ID = '70000000-0000-0000-0000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-project-read-'.bin2hex(random_bytes(12));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_project_detail_reads_the_projects_owned_mysql_record_after_current_identity_authorization(): void
    {
        $user = $this->mappedUser();
        $this->createProject();
        Passport::actingAs($user);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertNotFound();

        $this->createProjectReadGrant();

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)
            ->assertOk()
            ->assertJsonPath('data.id', self::PROJECT_ID)
            ->assertJsonPath('data.label', 'Synthetic Clinic')
            ->assertJsonPath('data.record_version', 3)
            ->assertJsonPath('data.settings.settings_version', 1)
            ->assertJsonPath('data.settings.timezone', 'Africa/Cairo')
            ->assertJsonPath('data.settings.currency', 'EGP')
            ->assertJsonPath('data.settings.ui_locale', null)
            ->assertJsonPath('data.settings.can_manage', false);
    }

    public function test_project_detail_hides_missing_and_inaccessible_project_records_the_same_way(): void
    {
        $user = $this->mappedUser();
        $this->createProject();
        Passport::actingAs($user);

        $this->createProjectReadGrant();

        $this->getJson('/api/v1/projects/70000000-0000-0000-0000-000000000099')->assertNotFound();

        ScopedAccessGrant::query()->where('id', '80000000-0000-0000-0000-000000000001')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);

        $this->getJson('/api/v1/projects/'.self::PROJECT_ID)->assertNotFound();
    }

    public function test_project_notification_list_requires_current_project_read_authority(): void
    {
        $user = $this->mappedUser();
        $this->createProject();
        $notifications = app(ProjectNotifications::class);

        self::assertSame('inaccessible', $notifications->list($user, self::PROJECT_ID)['status']);

        $this->createProjectReadGrant();
        self::assertSame('ready', $notifications->list($user, self::PROJECT_ID)['status']);

        ScopedAccessGrant::query()->where('id', '80000000-0000-0000-0000-000000000001')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);

        self::assertSame('inaccessible', $notifications->list($user, self::PROJECT_ID)['status']);
    }

    public function test_project_notification_stream_emits_access_revoked_after_project_read_is_revoked(): void
    {
        $user = $this->mappedUser();
        $this->createProject();
        $request = Request::create('/api/v1/projects/'.self::PROJECT_ID.'/notifications/stream');
        $request->setUserResolver(static fn (): User => $user);

        $controller = app(StreamProjectNotificationsController::class);
        $notifications = app(ProjectNotifications::class);
        $denied = $controller($request, self::PROJECT_ID, $notifications);
        self::assertInstanceOf(JsonResponse::class, $denied);
        self::assertSame(404, $denied->getStatusCode());

        $this->createProjectReadGrant();
        $response = $controller($request, self::PROJECT_ID, $notifications);
        self::assertInstanceOf(StreamedResponse::class, $response);

        ScopedAccessGrant::query()->where('id', '80000000-0000-0000-0000-000000000001')
            ->update(['status' => 'revoked', 'revoked_at' => now()]);

        ob_start();
        $response->sendContent();
        $stream = (string) ob_get_clean();

        self::assertStringContainsString("event: access-revoked\ndata: {}", $stream);
        self::assertStringNotContainsString('event: inbox', $stream);
    }

    public function test_project_notification_stream_stops_sending_inbox_after_project_read_is_revoked(): void
    {
        $user = $this->mappedUser();
        $this->createProject();
        $this->createProjectReadGrant();
        $calls = 0;
        $actualNotifications = app(ProjectNotifications::class);
        $notifications = \Mockery::mock(ProjectNotificationLister::class);
        $notifications->shouldReceive('list')->times(3)->andReturnUsing(function () use (&$calls, $actualNotifications, $user): array {
            $calls++;
            if ($calls === 1) {
                return $actualNotifications->list($user, self::PROJECT_ID);
            }
            if ($calls === 2) {
                return ['status' => 'ready', 'items' => [[
                    'id' => '65000000-0000-0000-0000-000000000019',
                    'code' => 'design-concept-approved',
                    'targetPath' => '/dashboard/projects/'.self::PROJECT_ID.'/design#design-concept-approvals',
                    'readAt' => null,
                    'occurredAt' => '2026-11-13T10:00:00Z',
                ]]];
            }

            // Poll two has already returned and emitted its inbox event before poll three begins.
            ScopedAccessGrant::query()->where('id', '80000000-0000-0000-0000-000000000001')
                ->update(['status' => 'revoked', 'revoked_at' => now()]);

            return $actualNotifications->list($user, self::PROJECT_ID);
        });
        $request = Request::create('/api/v1/projects/'.self::PROJECT_ID.'/notifications/stream');
        $request->setUserResolver(static fn (): User => $user);

        $response = app(StreamProjectNotificationsController::class)($request, self::PROJECT_ID, $notifications);
        self::assertInstanceOf(StreamedResponse::class, $response);

        ob_start();
        $response->sendContent();
        $stream = (string) ob_get_clean();

        $inboxPosition = strpos($stream, "event: inbox\n");
        $revokedPosition = strpos($stream, "event: access-revoked\n");
        self::assertNotFalse($inboxPosition);
        self::assertNotFalse($revokedPosition);
        self::assertLessThan($revokedPosition, $inboxPosition);
        self::assertSame(1, substr_count($stream, "event: inbox\n"));
        self::assertSame("event: access-revoked\ndata: {}\n\n", substr($stream, $revokedPosition));
    }

    private function createProject(): Project
    {
        return Project::query()->create([
            'id' => self::PROJECT_ID,
            'label' => 'Synthetic Clinic',
            'owner_company_id' => self::COMPANY_ID,
            'creator_customer_user_id' => User::query()->firstOrFail()->id,
            'status' => 'fixture-active',
            'record_version' => 3,
            'business_revision' => 2,
            'settings_version' => 1,
            'timezone' => 'Africa/Cairo',
            'currency' => 'EGP',
            'settings_source_refs' => ['fixture:project-settings:v1'],
        ]);
    }

    private function mappedUser(): User
    {
        $user = User::factory()->create();

        Company::query()->create([
            'id' => self::COMPANY_ID,
            'label' => 'Synthetic Owner Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccount::query()->create([
            'id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'label' => 'Synthetic Owner CEO',
            'status' => 'active',
            'record_version' => 1,
        ]);

        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);

        return $user;
    }

    private function createProjectReadGrant(): void
    {
        ScopedAccessGrant::query()->create([
            'id' => '80000000-0000-0000-0000-000000000001',
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'role_id' => 'owner-ceo',
            'permission_ids' => ['project.read'],
            'context' => [],
            'restrictions' => [
                'phases' => ['ALL_PHASES'],
                'disciplines' => ['ALL_DISCIPLINES'],
                'recordStates' => ['ALL_RECORD_STATES'],
            ],
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addHour(),
            'grantor_customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
        ]);
    }
}
