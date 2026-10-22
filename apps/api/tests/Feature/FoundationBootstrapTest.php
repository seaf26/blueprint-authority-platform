<?php

namespace Tests\Feature;

use App\Modules\Foundation\Repositories\Contracts\FoundationStatusRepository;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class FoundationBootstrapTest extends TestCase
{
    use RefreshDatabase;

    public function test_health_endpoint_reports_the_foundation_boundary(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertExactJson([
                'data' => [
                    'service' => 'blueprint-authority-api',
                    'status' => 'ok',
                ],
            ]);
    }

    public function test_health_endpoint_returns_service_unavailable_when_database_is_unreachable(): void
    {
        $this->app->instance(FoundationStatusRepository::class, new class implements FoundationStatusRepository
        {
            public function databaseIsReachable(): bool
            {
                return false;
            }
        });

        $this->getJson('/api/v1/health')
            ->assertStatus(503)
            ->assertExactJson([
                'data' => [
                    'service' => 'blueprint-authority-api',
                    'status' => 'unavailable',
                ],
            ]);
    }

    public function test_database_seeder_does_not_create_a_default_account(): void
    {
        $this->artisan('db:seed', ['--class' => DatabaseSeeder::class])->assertExitCode(0);

        $this->assertDatabaseCount('users', 0);
    }

    public function test_outbox_schema_keeps_idempotency_and_scope_metadata(): void
    {
        DB::table('outbox_messages')->insert([
            'id' => '018f8f04-708f-7b82-a4a9-0375076a02f5',
            'event_id' => '018f8f04-708f-7b82-a4a9-0375076a02f6',
            'event_type' => 'foundation.health.checked',
            'schema_version' => 1,
            'aggregate_type' => 'foundation',
            'aggregate_id' => '40000000-0000-0000-0000-000000000001',
            'scope_company_id' => '00000000-0000-0000-0000-000000000001',
            'scope_project_id' => '00000000-0000-0000-0000-000000000010',
            'payload' => json_encode(['status' => 'ok'], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->assertDatabaseCount('outbox_messages', 1);
    }
}
