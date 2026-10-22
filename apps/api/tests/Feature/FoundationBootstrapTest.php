<?php

namespace Tests\Feature;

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

    public function test_outbox_schema_keeps_idempotency_and_scope_metadata(): void
    {
        DB::table('outbox_messages')->insert([
            'id' => '018f8f04-708f-7b82-a4a9-0375076a02f5',
            'event_id' => '018f8f04-708f-7b82-a4a9-0375076a02f6',
            'event_type' => 'foundation.health.checked',
            'schema_version' => 1,
            'aggregate_type' => 'foundation',
            'aggregate_id' => 'api',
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
