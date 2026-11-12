<?php

namespace Tests\Feature\Penalties;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Penalties\Services\RecordNcrDeadlinePenaltyCandidateSource;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RecordNcrDeadlinePenaltyCandidateSourceTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_records_an_overdue_manual_ncr_deadline_source_once_without_financial_state(): void
    {
        $consumer = app(RecordNcrDeadlinePenaltyCandidateSource::class);
        $event = $this->event();

        self::assertTrue($consumer->supports($event));
        $consumer->consume($event);
        $consumer->consume($event);

        self::assertDatabaseCount('penalty_ncr_deadline_candidate_sources', 1);
        self::assertDatabaseHas('penalty_ncr_deadline_candidate_sources', [
            'source_event_id' => $event->eventId,
            'project_id' => $event->payload['scope']['projectId'],
            'contract_id' => $event->payload['scope']['contractId'],
            'ncr_record_id' => $event->aggregateId,
            'deadline_record_type' => 'ncr-deadline-revision',
            'deadline_record_id' => $event->payload['payload']['deadlineRef']['recordId'],
            'deadline_business_version' => 2,
            'severity' => 'major',
        ]);
        foreach (['amount', 'currency', 'formula', 'liability_status', 'payment_status', 'deduction_status'] as $column) {
            self::assertFalse(Schema::hasColumn('penalty_ncr_deadline_candidate_sources', $column));
        }
    }

    public function test_it_rejects_a_deadline_that_was_not_overdue_at_detection(): void
    {
        $event = $this->event();
        $payload = $event->payload;
        $payload['payload']['effectiveDeadlineAt'] = '2026-11-11T11:00:00+00:00';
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
        app(RecordNcrDeadlinePenaltyCandidateSource::class)->consume($malformed);
    }

    public function test_it_rejects_same_event_id_replayed_with_changed_facts(): void
    {
        $consumer = app(RecordNcrDeadlinePenaltyCandidateSource::class);
        $event = $this->event();
        $consumer->consume($event);
        $payload = $event->payload;
        $payload['payload']['severity'] = 'critical';
        $replay = new WorkflowOutboxMessagePublished(
            eventId: $event->eventId,
            eventType: $event->eventType,
            schemaVersion: $event->schemaVersion,
            aggregateType: $event->aggregateType,
            aggregateId: $event->aggregateId,
            scopeCompanyId: $event->scopeCompanyId,
            scopeProjectId: $event->scopeProjectId,
            payload: $payload,
            occurredAt: $event->occurredAt,
            attempt: 2,
        );

        $this->expectException(\UnexpectedValueException::class);
        $consumer->consume($replay);
    }

    private function event(): WorkflowOutboxMessagePublished
    {
        $ncrId = '123e4567-e89b-42d3-a456-426614174401';
        $revisionId = '123e4567-e89b-42d3-a456-426614174402';
        $projectId = '123e4567-e89b-42d3-a456-426614174403';
        $contractId = '123e4567-e89b-42d3-a456-426614174404';
        $companyId = '123e4567-e89b-42d3-a456-426614174405';
        $detectedAt = '2026-11-11T10:00:00+00:00';

        return new WorkflowOutboxMessagePublished(
            eventId: '123e4567-e89b-42d3-a456-426614174406',
            eventType: 'site.ncr.response-deadline-candidate.recorded',
            schemaVersion: 1,
            aggregateType: 'site.manual-ncr-deadline',
            aggregateId: $ncrId,
            scopeCompanyId: $companyId,
            scopeProjectId: $projectId,
            payload: [
                'eventId' => '123e4567-e89b-42d3-a456-426614174406',
                'eventType' => 'site.ncr.response-deadline-candidate.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
                'source' => ['recordType' => 'ncr-deadline-revision', 'recordId' => $revisionId, 'businessVersion' => 2],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
                'occurredAt' => $detectedAt,
                'recordedAt' => $detectedAt,
                'payload' => [
                    'kind' => 'manual-ncr-response-deadline-candidate',
                    'ncrRef' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
                    'deadlineRef' => ['recordType' => 'ncr-deadline-revision', 'recordId' => $revisionId, 'businessVersion' => 2],
                    'contractBusinessVersion' => 1,
                    'origin' => 'manual',
                    'severity' => 'major',
                    'originalDeadlineAt' => '2026-11-10T10:00:00+00:00',
                    'effectiveDeadlineAt' => '2026-11-10T12:00:00+00:00',
                    'overdueDetectedAt' => $detectedAt,
                ],
            ],
            occurredAt: $detectedAt,
            attempt: 1,
        );
    }
}
