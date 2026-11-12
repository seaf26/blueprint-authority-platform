<?php

namespace Tests\Feature\Penalties;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Penalties\Services\RecordMilestoneDateVarianceCandidateSource;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RecordMilestoneDateVarianceCandidateSourceTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_records_an_explicit_late_milestone_report_once_without_financial_state(): void
    {
        $consumer = app(RecordMilestoneDateVarianceCandidateSource::class);
        $event = $this->event();

        self::assertTrue($consumer->supports($event));
        $consumer->consume($event);
        $consumer->consume($event);

        self::assertDatabaseCount('penalty_milestone_date_variance_sources', 1);
        self::assertDatabaseHas('penalty_milestone_date_variance_sources', [
            'source_event_id' => $event->eventId,
            'project_id' => $event->payload['scope']['projectId'],
            'company_id' => $event->scopeCompanyId,
            'contract_id' => $event->payload['scope']['contractId'],
            'report_record_id' => $event->aggregateId,
            'programme_record_id' => $event->payload['payload']['programmeRef']['recordId'],
            'milestone_ref' => 'Synthetic milestone A-1',
            'planned_end' => '2026-11-02',
            'reported_actual_end' => '2026-11-05',
            'week_ending' => '2026-11-15',
        ]);
        foreach (['amount', 'currency', 'formula', 'liability_status', 'payment_status', 'deduction_status'] as $column) {
            self::assertFalse(Schema::hasColumn('penalty_milestone_date_variance_sources', $column));
        }
    }

    public function test_it_rejects_non_variance_and_unbound_or_future_reported_dates(): void
    {
        foreach ([
            static function (array &$envelope): void {
                $envelope['payload']['reportedActualEnd'] = '2026-11-02';
            },
            static function (array &$envelope): void {
                $envelope['payload']['reportedActualEnd'] = '2026-11-16';
            },
            static function (array &$envelope): void {
                $envelope['source']['recordId'] = '123e4567-e89b-42d3-a456-426614174299';
            },
            static function (array &$envelope): void {
                $envelope['payload']['amount'] = 100;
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
                app(RecordMilestoneDateVarianceCandidateSource::class)->consume($malformed);
                self::fail('Malformed milestone date variance event was accepted.');
            } catch (\UnexpectedValueException) {
                self::assertDatabaseCount('penalty_milestone_date_variance_sources', 0);
            }
        }
    }

    private function event(): WorkflowOutboxMessagePublished
    {
        $eventId = '123e4567-e89b-42d3-a456-426614174501';
        $reportId = '123e4567-e89b-42d3-a456-426614174502';
        $programmeId = '123e4567-e89b-42d3-a456-426614174503';
        $projectId = '123e4567-e89b-42d3-a456-426614174504';
        $companyId = '123e4567-e89b-42d3-a456-426614174505';
        $contractId = '123e4567-e89b-42d3-a456-426614174506';
        $occurredAt = '2026-11-15T10:00:00+00:00';

        return new WorkflowOutboxMessagePublished(
            eventId: $eventId,
            eventType: 'contracts.programme.milestone-date-variance.recorded',
            schemaVersion: 1,
            aggregateType: 'contract.programme-milestone-variance',
            aggregateId: $reportId,
            scopeCompanyId: $companyId,
            scopeProjectId: $projectId,
            payload: [
                'eventId' => $eventId,
                'eventType' => 'contracts.programme.milestone-date-variance.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'contracts', 'version' => '1.0.0'],
                'source' => ['recordType' => 'contract-weekly-progress-report', 'recordId' => $reportId, 'businessVersion' => 1],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
                'occurredAt' => $occurredAt,
                'recordedAt' => $occurredAt,
                'causationId' => '123e4567-e89b-42d3-a456-426614174507',
                'payload' => [
                    'kind' => 'reported-milestone-date-variance-source',
                    'programmeRef' => ['recordType' => 'contract-programme', 'recordId' => $programmeId, 'businessVersion' => 1],
                    'reportRef' => ['recordType' => 'contract-weekly-progress-report', 'recordId' => $reportId, 'businessVersion' => 1],
                    'activityId' => 'A-1',
                    'milestoneRef' => 'Synthetic milestone A-1',
                    'plannedEnd' => '2026-11-02',
                    'reportedActualEnd' => '2026-11-05',
                    'weekEnding' => '2026-11-15',
                    'correctionOfReportId' => null,
                ],
            ],
            occurredAt: $occurredAt,
            attempt: 1,
        );
    }
}
