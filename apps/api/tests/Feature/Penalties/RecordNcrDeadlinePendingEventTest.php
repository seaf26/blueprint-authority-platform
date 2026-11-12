<?php

namespace Tests\Feature\Penalties;

use App\Modules\Penalties\Services\RecordNcrDeadlinePendingEvent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class RecordNcrDeadlinePendingEventTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_requires_late_response_and_an_exact_signed_rule_with_a_configured_cap(): void
    {
        $detector = app(RecordNcrDeadlinePendingEvent::class);
        $candidate = $this->candidate();

        self::assertSame(['status' => 'unavailable', 'event_id' => null], $detector->execute($candidate, null));
        self::assertSame(['status' => 'unavailable', 'event_id' => null], $detector->execute($candidate, $this->rule(['cap_value' => null])));
        self::assertSame(['status' => 'unavailable', 'event_id' => null], $detector->execute([...$candidate, 'response_was_timely' => true], $this->rule()));
        self::assertSame(['status' => 'unavailable', 'event_id' => null], $detector->execute([
            ...$candidate,
            'response_history' => [['response_was_timely' => true]],
        ], $this->rule()));
        self::assertDatabaseCount('penalty_ncr_deadline_pending_events', 0);
    }

    public function test_it_creates_one_keyed_pending_event_and_rejects_changed_replays(): void
    {
        $detector = app(RecordNcrDeadlinePendingEvent::class);
        $candidate = $this->candidate();
        $rule = $this->rule();

        $first = $detector->execute($candidate, $rule);
        $retry = $detector->execute($candidate, $rule);

        self::assertSame('pending', $first['status']);
        self::assertSame($first, $retry);
        self::assertDatabaseCount('penalty_ncr_deadline_pending_events', 1);
        self::assertDatabaseHas('penalty_ncr_deadline_pending_events', [
            'id' => $first['event_id'],
            'status' => 'Pending',
            'rule_record_id' => $rule['rule_record_id'],
            'rule_business_version' => $rule['rule_business_version'],
            'cap_value' => '2500.00',
            'cap_currency' => 'USD',
        ]);

        $this->expectException(\RuntimeException::class);
        $detector->execute($candidate, $this->rule(['cap_value' => '3000.00']));
    }

    public function test_a_new_ncr_business_version_gets_its_own_pending_event_identity(): void
    {
        $detector = app(RecordNcrDeadlinePendingEvent::class);
        $candidate = $this->candidate();

        $first = $detector->execute($candidate, $this->rule());
        $revised = $detector->execute([
            ...$candidate,
            'ncr_ref' => [...$candidate['ncr_ref'], 'businessVersion' => 2],
        ], $this->rule());

        self::assertSame('pending', $first['status']);
        self::assertSame('pending', $revised['status']);
        self::assertNotSame($first['event_id'], $revised['event_id']);
        self::assertDatabaseCount('penalty_ncr_deadline_pending_events', 2);
        $this->assertDatabaseHas('penalty_ncr_deadline_pending_events', [
            'id' => $revised['event_id'],
            'ncr_business_version' => 2,
        ]);
    }

    /** @return array<string,mixed> */
    private function candidate(): array
    {
        return [
            'project_id' => '123e4567-e89b-42d3-a456-426614174403',
            'contract_id' => '123e4567-e89b-42d3-a456-426614174404',
            'contract_business_version' => 3,
            'ncr_ref' => ['recordId' => '123e4567-e89b-42d3-a456-426614174401', 'businessVersion' => 1],
            'deadline_ref' => ['recordId' => '123e4567-e89b-42d3-a456-426614174402', 'businessVersion' => 1],
            'original_deadline_at' => '2026-11-10T10:00:00+00:00',
            'effective_deadline_at' => '2026-11-10T10:00:00+00:00',
            'detected_at' => '2026-11-11T10:00:00+00:00',
            'response_was_timely' => false,
            'response_history' => [],
        ];
    }

    /** @return array<string,mixed> */
    private function rule(array $overrides = []): array
    {
        return array_replace([
            'signature_verified' => true,
            'project_id' => '123e4567-e89b-42d3-a456-426614174403',
            'contract_record_id' => '123e4567-e89b-42d3-a456-426614174404',
            'contract_business_version' => 3,
            'rule_record_id' => '123e4567-e89b-42d3-a456-426614174405',
            'rule_business_version' => 2,
            'cap_value' => '2500.00',
            'cap_currency' => 'USD',
        ], $overrides);
    }
}
