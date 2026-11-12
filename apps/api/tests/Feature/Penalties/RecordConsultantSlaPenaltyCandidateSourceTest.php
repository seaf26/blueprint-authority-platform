<?php

namespace Tests\Feature\Penalties;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Penalties\Services\RecordConsultantSlaPenaltyCandidateSource;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RecordConsultantSlaPenaltyCandidateSourceTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_records_exact_site_breach_source_once_without_financial_state(): void
    {
        $consumer = app(RecordConsultantSlaPenaltyCandidateSource::class);
        $event = $this->event();

        self::assertTrue($consumer->supports($event));
        $consumer->consume($event);
        $consumer->consume($event);

        self::assertDatabaseCount('penalty_candidate_source_events', 1);
        self::assertDatabaseHas('penalty_candidate_source_events', [
            'source_event_id' => $event->eventId,
            'project_id' => $event->payload['scope']['projectId'],
            'contract_id' => $event->payload['scope']['contractId'],
            'source_record_id' => $event->aggregateId,
            'inspection_record_id' => $event->payload['payload']['irRef']['recordId'],
        ]);
        foreach (['amount', 'currency', 'formula', 'liability_status', 'payment_status', 'deduction_status'] as $column) {
            self::assertFalse(Schema::hasColumn('penalty_candidate_source_events', $column));
        }
    }

    public function test_it_rejects_a_second_event_claiming_the_same_breach_with_changed_facts(): void
    {
        $consumer = app(RecordConsultantSlaPenaltyCandidateSource::class);
        $first = $this->event();
        $consumer->consume($first);

        $changedPayload = $first->payload;
        $changedPayload['payload']['recordedAt'] = '2026-11-11T10:01:00+00:00';
        $replay = new WorkflowOutboxMessagePublished(
            eventId: '123e4567-e89b-42d3-a456-426614174299',
            eventType: $first->eventType,
            schemaVersion: $first->schemaVersion,
            aggregateType: $first->aggregateType,
            aggregateId: $first->aggregateId,
            scopeCompanyId: $first->scopeCompanyId,
            scopeProjectId: $first->scopeProjectId,
            payload: $changedPayload,
            occurredAt: $first->occurredAt,
            attempt: 1,
        );

        $this->expectException(\UnexpectedValueException::class);
        $consumer->consume($replay);
    }

    public function test_it_rejects_the_same_event_id_with_changed_source_payload(): void
    {
        $consumer = app(RecordConsultantSlaPenaltyCandidateSource::class);
        $event = $this->event();
        $consumer->consume($event);

        $changedPayload = $event->payload;
        $changedPayload['payload']['recordedAt'] = '2026-11-11T10:01:00+00:00';
        $replay = new WorkflowOutboxMessagePublished(
            eventId: $event->eventId,
            eventType: $event->eventType,
            schemaVersion: $event->schemaVersion,
            aggregateType: $event->aggregateType,
            aggregateId: $event->aggregateId,
            scopeCompanyId: $event->scopeCompanyId,
            scopeProjectId: $event->scopeProjectId,
            payload: $changedPayload,
            occurredAt: $event->occurredAt,
            attempt: 2,
        );

        $this->expectException(\UnexpectedValueException::class);
        $consumer->consume($replay);
    }

    public function test_it_rejects_mismatched_scope_and_source_references(): void
    {
        $event = $this->event();
        $payload = $event->payload;
        $payload['scope']['projectId'] = '123e4567-e89b-42d3-a456-426614174298';
        $malformed = new WorkflowOutboxMessagePublished(
            eventId: $event->eventId,
            eventType: $event->eventType,
            schemaVersion: $event->schemaVersion,
            aggregateType: $event->aggregateType,
            aggregateId: $event->aggregateId,
            scopeCompanyId: $event->scopeCompanyId,
            scopeProjectId: $event->scopeProjectId,
            payload: $payload,
            occurredAt: $event->occurredAt,
            attempt: 1,
        );

        $this->expectException(\UnexpectedValueException::class);
        app(RecordConsultantSlaPenaltyCandidateSource::class)->consume($malformed);
    }

    public function test_it_rejects_impossible_source_timestamp_ordering(): void
    {
        $event = $this->event();
        $payload = $event->payload;
        $payload['payload']['adjustedDueAt'] = '2026-11-10T13:00:00+00:00';
        $malformed = new WorkflowOutboxMessagePublished(
            eventId: $event->eventId,
            eventType: $event->eventType,
            schemaVersion: $event->schemaVersion,
            aggregateType: $event->aggregateType,
            aggregateId: $event->aggregateId,
            scopeCompanyId: $event->scopeCompanyId,
            scopeProjectId: $event->scopeProjectId,
            payload: $payload,
            occurredAt: $event->occurredAt,
            attempt: 1,
        );

        $this->expectException(\UnexpectedValueException::class);
        app(RecordConsultantSlaPenaltyCandidateSource::class)->consume($malformed);
    }

    public function test_it_rejects_envelope_drift_and_unbound_evaluation_or_causation(): void
    {
        foreach ([
            static function (array &$payload): void {
                $payload['producer']['version'] = '9.9.9';
            },
            static function (array &$payload): void {
                $payload['evaluation']['evaluatedAt'] = '2026-11-11T10:01:00+00:00';
            },
            static function (array &$payload): void {
                $payload['causation']['sourceRef']['recordId'] = '123e4567-e89b-42d3-a456-426614174299';
            },
            static function (array &$payload): void {
                $payload['scope']['unexpected'] = true;
            },
            static function (array &$payload): void {
                $payload['payload']['amount'] = 100;
            },
        ] as $mutate) {
            $event = $this->event();
            $payload = $event->payload;
            $mutate($payload);
            $malformed = new WorkflowOutboxMessagePublished(
                eventId: $event->eventId,
                eventType: $event->eventType,
                schemaVersion: $event->schemaVersion,
                aggregateType: $event->aggregateType,
                aggregateId: $event->aggregateId,
                scopeCompanyId: $event->scopeCompanyId,
                scopeProjectId: $event->scopeProjectId,
                payload: $payload,
                occurredAt: $event->occurredAt,
                attempt: 1,
            );

            try {
                app(RecordConsultantSlaPenaltyCandidateSource::class)->consume($malformed);
                self::fail('Malformed consultant SLA source event was accepted.');
            } catch (\UnexpectedValueException) {
                self::assertDatabaseCount('penalty_candidate_source_events', 0);
            }
        }
    }

    private function event(): WorkflowOutboxMessagePublished
    {
        $breachId = '123e4567-e89b-42d3-a456-426614174201';
        $projectId = '123e4567-e89b-42d3-a456-426614174202';
        $contractId = '123e4567-e89b-42d3-a456-426614174203';
        $companyId = '123e4567-e89b-42d3-a456-426614174206';
        $detectedAt = '2026-11-10T18:00:00+00:00';
        $recordedAt = '2026-11-11T10:00:00+00:00';

        return new WorkflowOutboxMessagePublished(
            eventId: '123e4567-e89b-42d3-a456-426614174204',
            eventType: 'site.inspection.consultant-breach.recorded',
            schemaVersion: 1,
            aggregateType: 'site.consultant-sla-breach',
            aggregateId: $breachId,
            scopeCompanyId: $companyId,
            scopeProjectId: $projectId,
            payload: [
                'eventId' => '123e4567-e89b-42d3-a456-426614174204',
                'eventType' => 'site.inspection.consultant-breach.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
                'evaluation' => ['kind' => 'supplied-source-deadline-evaluation', 'sourceContract' => 'site-contracts/v1', 'evaluatedAt' => $recordedAt],
                'source' => ['recordType' => 'consultant-sla-breach', 'recordId' => $breachId, 'businessVersion' => 1],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
                'occurredAt' => $detectedAt,
                'recordedAt' => $recordedAt,
                'causation' => ['kind' => 'breach-recording', 'sourceRef' => ['recordType' => 'inspection-request', 'recordId' => '123e4567-e89b-42d3-a456-426614174205', 'businessVersion' => 2]],
                'payload' => [
                    'kind' => 'inspection-breach',
                    'irRef' => ['recordType' => 'inspection-request', 'recordId' => '123e4567-e89b-42d3-a456-426614174205', 'businessVersion' => 2],
                    'breachRef' => ['recordType' => 'consultant-sla-breach', 'recordId' => $breachId, 'businessVersion' => 1],
                    'submittedAt' => '2026-11-10T10:00:00+00:00',
                    'originalDueAt' => '2026-11-10T14:00:00+00:00',
                    'adjustedDueAt' => '2026-11-10T14:00:00+00:00',
                    'escalationDueAt' => $detectedAt,
                    'responsibility' => 'Consultant',
                ],
            ],
            occurredAt: $detectedAt,
            attempt: 1,
        );
    }
}
