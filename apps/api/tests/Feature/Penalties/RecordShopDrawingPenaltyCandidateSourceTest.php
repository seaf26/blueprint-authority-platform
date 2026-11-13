<?php

namespace Tests\Feature\Penalties;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Penalties\Services\RecordShopDrawingPenaltyCandidateSource;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RecordShopDrawingPenaltyCandidateSourceTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_records_only_third_and_later_negative_review_sources_once(): void
    {
        $consumer = app(RecordShopDrawingPenaltyCandidateSource::class);
        $event = $this->event();

        self::assertTrue($consumer->supports($event));
        $consumer->consume($event);
        $consumer->consume($event);

        self::assertDatabaseCount('penalty_shop_drawing_candidate_sources', 1);
        self::assertDatabaseHas('penalty_shop_drawing_candidate_sources', [
            'source_event_id' => $event->eventId,
            'project_id' => $event->payload['scope']['projectId'],
            'contract_id' => $event->payload['scope']['contractId'],
            'review_record_id' => $event->aggregateId,
            'drawing_record_id' => $event->payload['payload']['drawingRef']['recordId'],
            'rejection_number' => 3,
            'decision' => 'rejected',
        ]);
        foreach (['amount', 'currency', 'formula', 'liability_status', 'payment_status', 'deduction_status'] as $column) {
            self::assertFalse(Schema::hasColumn('penalty_shop_drawing_candidate_sources', $column));
        }
    }

    public function test_it_rejects_non_candidate_or_malformed_review_events(): void
    {
        $event = $this->event();
        $payload = $event->payload;
        $payload['payload']['rejectionNumber'] = 2;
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
        app(RecordShopDrawingPenaltyCandidateSource::class)->consume($malformed);
    }

    public function test_it_rejects_invalid_company_scope_and_unbound_occurrence_time(): void
    {
        foreach ([
            static function (array &$payload): void {
                $payload['scope']['companyId'] = null;
            },
            static function (array &$payload): void {
                $payload['occurredAt'] = '2026-11-11T10:01:00+00:00';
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
                app(RecordShopDrawingPenaltyCandidateSource::class)->consume($malformed);
                self::fail('Malformed shop-drawing source event was accepted.');
            } catch (\UnexpectedValueException) {
                self::assertDatabaseCount('penalty_shop_drawing_candidate_sources', 0);
            }
        }
    }

    public function test_it_rejects_the_same_event_id_with_changed_review_facts(): void
    {
        $consumer = app(RecordShopDrawingPenaltyCandidateSource::class);
        $event = $this->event();
        $consumer->consume($event);

        $payload = $event->payload;
        $payload['payload']['reason'] = 'Changed source fact.';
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
        $reviewId = '123e4567-e89b-42d3-a456-426614174301';
        $projectId = '123e4567-e89b-42d3-a456-426614174302';
        $contractId = '123e4567-e89b-42d3-a456-426614174303';
        $companyId = '123e4567-e89b-42d3-a456-426614174304';
        $occurredAt = '2026-11-11T10:00:00+00:00';

        return new WorkflowOutboxMessagePublished(
            eventId: '123e4567-e89b-42d3-a456-426614174305',
            eventType: 'site.drawing.negative-review-candidate.recorded',
            schemaVersion: 1,
            aggregateType: 'site.contractor-drawing-review',
            aggregateId: $reviewId,
            scopeCompanyId: $companyId,
            scopeProjectId: $projectId,
            payload: [
                'eventId' => '123e4567-e89b-42d3-a456-426614174305',
                'eventType' => 'site.drawing.negative-review-candidate.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
                'source' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $reviewId, 'businessVersion' => 1],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
                'occurredAt' => $occurredAt,
                'recordedAt' => $occurredAt,
                'causationId' => '123e4567-e89b-42d3-a456-426614174308',
                'payload' => [
                    'kind' => 'shop-drawing-negative-review-candidate',
                    'reviewRef' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $reviewId, 'businessVersion' => 1],
                    'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => '123e4567-e89b-42d3-a456-426614174306', 'businessVersion' => 3],
                    'seriesId' => '123e4567-e89b-42d3-a456-426614174307',
                    'seriesRevision' => 3,
                    'contractBusinessVersion' => 1,
                    'rejectionNumber' => 3,
                    'decision' => 'rejected',
                    'reason' => 'Does not match the approved detail.',
                    'decidedAt' => $occurredAt,
                ],
            ],
            occurredAt: $occurredAt,
            attempt: 1,
        );
    }
}
