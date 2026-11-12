<?php

namespace Tests\Feature\Foundation;

use App\Modules\Foundation\Services\AppendSharedAuditEvent;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class SharedAuditEventPersistenceTest extends TestCase
{
    use RefreshDatabase;

    public function test_committed_audit_event_is_stored_with_server_recorded_time_and_exact_scope(): void
    {
        $event = $this->event();
        $event['recordedAt'] = '2000-01-01T00:00:00Z';

        DB::transaction(fn () => app(AppendSharedAuditEvent::class)->append($event));

        $stored = DB::table('shared_audit_events')->where('event_id', $event['eventId'])->first();
        self::assertNotNull($stored);
        self::assertSame('identity.access-grant.issued', $stored->event_type);
        self::assertSame($event['actor']['ipAddress'], $stored->actor_ip_address);
        self::assertSame($event['scope']['projectId'], $stored->scope_project_id);
        self::assertSame($event['record']['recordId'], $stored->record_id);
        self::assertNull($stored->before_version);
        self::assertSame(1, (int) $stored->after_version);
        self::assertGreaterThan('2000-01-01 00:00:00', $stored->recorded_at);

        $payload = json_decode($stored->payload, true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('scoped-access-grant', $payload['record']['recordType']);
        self::assertSame('project', $payload['scope']['kind']);
        self::assertGreaterThan('2000-01-01T00:00:00Z', $payload['recordedAt']);
    }

    public function test_audit_events_reject_updates_and_deletes_at_database_level(): void
    {
        $event = $this->event();
        DB::transaction(fn () => app(AppendSharedAuditEvent::class)->append($event));

        try {
            DB::table('shared_audit_events')->where('event_id', $event['eventId'])->update(['decision' => 'revoked']);
            self::fail('Database must reject audit event updates.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('append-only', strtolower($exception->getMessage()));
        }

        try {
            DB::table('shared_audit_events')->where('event_id', $event['eventId'])->delete();
            self::fail('Database must reject audit event deletion.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('append-only', strtolower($exception->getMessage()));
        }
    }

    public function test_audit_events_reject_a_duplicate_source_record_version_with_a_new_event_id(): void
    {
        $event = $this->event();
        DB::transaction(fn () => app(AppendSharedAuditEvent::class)->append($event));

        $duplicate = $this->event();
        $duplicate['eventId'] = '51000000-0000-4000-8000-000000000099';

        try {
            DB::transaction(fn () => app(AppendSharedAuditEvent::class)->append($duplicate));
            self::fail('A source record version must produce only one shared audit event.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('shared_audit_record_version_once', strtolower($exception->getMessage()));
        }

        $this->assertDatabaseCount('shared_audit_events', 1);
        $this->assertDatabaseHas('shared_audit_events', [
            'event_id' => $event['eventId'],
            'record_id' => $event['record']['recordId'],
            'after_version' => 1,
        ]);
        $this->assertDatabaseMissing('shared_audit_events', ['event_id' => $duplicate['eventId']]);
    }

    public function test_audit_write_requires_an_enclosing_domain_transaction_and_rolls_back_with_it(): void
    {
        $event = $this->event();
        try {
            app(AppendSharedAuditEvent::class)->append($event);
            self::fail('Audit event writer must not commit independently.');
        } catch (\LogicException $exception) {
            self::assertStringContainsString('transaction', strtolower($exception->getMessage()));
        }

        try {
            DB::transaction(function () use ($event): void {
                app(AppendSharedAuditEvent::class)->append($event);
                throw new \RuntimeException('rollback test');
            });
            self::fail('Expected synthetic rollback.');
        } catch (\RuntimeException $exception) {
            self::assertSame('rollback test', $exception->getMessage());
        }

        $this->assertDatabaseMissing('shared_audit_events', ['event_id' => $event['eventId']]);
    }

    public function test_invalid_event_versions_and_mixed_scope_are_rejected_before_persistence(): void
    {
        foreach ([
            ['schemaVersion' => '1'],
            ['occurredAt' => '2026-10-28'],
            ['occurredAt' => '2026-10-28 09:30:00'],
            ['recordedAt' => '2026-10-28'],
            ['recordedAt' => '2026-10-28 09:30:00'],
            ['record' => ['beforeVersion' => 2, 'afterVersion' => 4]],
            ['scope' => ['kind' => 'project', 'tenderId' => '52000000-0000-4000-8000-000000000051']],
            ['record' => ['recordType' => 'paymob-refund']],
        ] as $change) {
            $event = array_replace_recursive($this->event(), $change);
            try {
                DB::transaction(fn () => app(AppendSharedAuditEvent::class)->append($event));
                self::fail('Invalid audit event should be rejected.');
            } catch (\InvalidArgumentException) {
                $this->assertDatabaseCount('shared_audit_events', 0);
            }
        }
    }

    public function test_event_payload_rejects_undeclared_private_fields(): void
    {
        $event = $this->event();
        $event['privateEvidenceBody'] = 'synthetic private evidence body';

        try {
            DB::transaction(fn () => app(AppendSharedAuditEvent::class)->append($event));
            self::fail('Undeclared private payload fields must not be persisted.');
        } catch (\InvalidArgumentException) {
            $this->assertDatabaseCount('shared_audit_events', 0);
        }
    }

    /** @return array<string,mixed> */
    private function event(): array
    {
        $path = dirname(base_path(), 2).'/contracts/fixtures/audit-event.fixture.json';
        $fixture = json_decode(file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);

        return $fixture['events'][0];
    }
}
