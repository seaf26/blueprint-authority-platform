<?php

namespace App\Modules\Penalties\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowEventInbox;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;
use App\Modules\Site\Repositories\Contracts\NegativeDrawingReviewSourceReader;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Stores third-and-later negative drawing-review facts, never a charge decision. */
final readonly class RecordShopDrawingPenaltyCandidateSource implements WorkflowOutboxConsumer
{
    private const CONSUMER_ID = 'penalties.shop-drawing-source.v1';

    public function __construct(
        private WorkflowEventInbox $inbox,
        private NegativeDrawingReviewSourceReader $siteSources,
    ) {}

    public function eventTypes(): array
    {
        return ['site.drawing.negative-review-candidate.recorded'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        return $event->eventType === 'site.drawing.negative-review-candidate.recorded' && $event->schemaVersion === 1;
    }

    public function consume(WorkflowOutboxMessagePublished $event): void
    {
        if (! $this->supports($event)) {
            return;
        }

        $source = $this->parse($event);
        if ($source === null || ! $this->siteSources->matchesNegativeDrawingReviewSource($source, $event->payload['causationId'])) {
            throw new \UnexpectedValueException('Shop-drawing candidate source event does not match its v1 contract.');
        }

        $eventReplay = DB::table('penalty_shop_drawing_candidate_sources')
            ->where('source_event_id', $event->eventId)
            ->value('source_payload_sha256');
        if (is_string($eventReplay)) {
            if (! hash_equals($eventReplay, $source['source_payload_sha256'])) {
                throw new \UnexpectedValueException('A shop-drawing source event ID was replayed with different immutable facts.');
            }

            return;
        }

        $this->inbox->consume(self::CONSUMER_ID, $event->eventId, function () use ($event, $source): void {
            $existing = DB::table('penalty_shop_drawing_candidate_sources')
                ->where('review_record_id', $source['review_record_id'])
                ->where('review_business_version', $source['review_business_version'])
                ->first(['source_event_id', 'source_payload_sha256']);
            if ($existing !== null) {
                if ($existing->source_event_id !== $event->eventId || ! hash_equals($existing->source_payload_sha256, $source['source_payload_sha256'])) {
                    throw new \UnexpectedValueException('A shop-drawing review source was replayed with different immutable facts.');
                }

                return;
            }

            DB::table('penalty_shop_drawing_candidate_sources')->insert([
                'source_event_id' => $event->eventId,
                ...$source,
                'created_at' => now(),
            ]);
        });
    }

    /** @return array<string,mixed>|null */
    private function parse(WorkflowOutboxMessagePublished $event): ?array
    {
        $envelope = $event->payload;
        $scope = $envelope['scope'] ?? null;
        $sourceRef = $envelope['source'] ?? null;
        $facts = $envelope['payload'] ?? null;
        $reviewRef = is_array($facts) ? ($facts['reviewRef'] ?? null) : null;
        $drawingRef = is_array($facts) ? ($facts['drawingRef'] ?? null) : null;
        $producer = $envelope['producer'] ?? null;

        if ($event->aggregateType !== 'site.contractor-drawing-review'
            || ! Str::isUuid($event->eventId)
            || ! is_array($scope) || ! is_array($sourceRef) || ! is_array($facts)
            || ! $this->hasKeys($envelope, ['eventId', 'eventType', 'schemaVersion', 'producer', 'source', 'scope', 'occurredAt', 'recordedAt', 'causationId', 'payload'])
            || ! $this->hasKeys($scope, ['projectId', 'companyId', 'contractId'])
            || ! is_array($producer) || ! $this->hasKeys($producer, ['module', 'version'])
            || ($producer['module'] ?? null) !== 'site-contract' || ($producer['version'] ?? null) !== '1.0.0'
            || ! is_string($envelope['causationId'] ?? null) || ! Str::isUuid($envelope['causationId'])
            || ($envelope['eventId'] ?? null) !== $event->eventId
            || ($envelope['eventType'] ?? null) !== $event->eventType
            || ($envelope['schemaVersion'] ?? null) !== $event->schemaVersion
            || ! $this->hasKeys($facts, ['kind', 'reviewRef', 'drawingRef', 'seriesId', 'seriesRevision', 'contractBusinessVersion', 'rejectionNumber', 'decision', 'reason', 'decidedAt'])
            || ($facts['kind'] ?? null) !== 'shop-drawing-negative-review-candidate'
            || ! $this->hasReference($sourceRef, 'site-contractor-drawing-review')
            || ! $this->hasReference($reviewRef, 'site-contractor-drawing-review')
            || ($reviewRef['businessVersion'] ?? null) !== 1
            || ! $this->hasReference($drawingRef, 'shop-drawing')
            || $sourceRef !== $reviewRef
            || $event->aggregateId !== $sourceRef['recordId']
            || ! Str::isUuid($scope['projectId'] ?? null)
            || ! Str::isUuid($scope['companyId'])
            || ! Str::isUuid($scope['contractId'] ?? null)
            || $scope['companyId'] !== $event->scopeCompanyId
            || $event->scopeProjectId !== $scope['projectId']
            || ! Str::isUuid($facts['seriesId'] ?? null)
            || ! $this->positiveInteger($facts['seriesRevision'] ?? null)
            || ! $this->positiveInteger($facts['contractBusinessVersion'] ?? null)
            || ! is_int($facts['rejectionNumber'] ?? null) || $facts['rejectionNumber'] < 3
            || ! in_array($facts['decision'] ?? null, ['rejected', 'revise-and-resubmit'], true)
            || ! is_string($facts['reason'] ?? null) || trim($facts['reason']) === '' || mb_strlen($facts['reason']) > 10000
            || ! $this->isTimestamp($facts['decidedAt'] ?? null)
            || ! $this->isTimestamp($envelope['occurredAt'] ?? null)
            || ! $this->isTimestamp($envelope['recordedAt'] ?? null)
            || ! $this->isTimestamp($event->occurredAt)
            || ! Carbon::parse($event->occurredAt)->equalTo(Carbon::parse($envelope['occurredAt']))
            || ! Carbon::parse($event->occurredAt)->equalTo(Carbon::parse($facts['decidedAt']))
            || ! Carbon::parse($envelope['recordedAt'])->equalTo(Carbon::parse($facts['decidedAt']))) {
            return null;
        }

        return [
            'project_id' => $scope['projectId'],
            'company_id' => $scope['companyId'],
            'contract_id' => $scope['contractId'],
            'review_record_id' => $reviewRef['recordId'],
            'review_business_version' => $reviewRef['businessVersion'],
            'drawing_record_id' => $drawingRef['recordId'],
            'drawing_business_version' => $drawingRef['businessVersion'],
            'series_id' => $facts['seriesId'],
            'series_revision' => $facts['seriesRevision'],
            'contract_business_version' => $facts['contractBusinessVersion'],
            'rejection_number' => $facts['rejectionNumber'],
            'decision' => $facts['decision'],
            'reason' => $facts['reason'],
            'decided_at' => Carbon::parse($facts['decidedAt']),
            'source_recorded_at' => Carbon::parse($envelope['recordedAt']),
            'source_payload_sha256' => hash('sha256', json_encode([
                'eventId' => $event->eventId,
                'eventType' => $event->eventType,
                'schemaVersion' => $event->schemaVersion,
                'aggregateType' => $event->aggregateType,
                'aggregateId' => $event->aggregateId,
                'scopeCompanyId' => $event->scopeCompanyId,
                'scopeProjectId' => $event->scopeProjectId,
                'outboxOccurredAt' => $event->occurredAt,
                'payload' => $envelope,
            ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES)),
        ];
    }

    private function hasReference(mixed $reference, string $type): bool
    {
        if (! is_array($reference)) {
            return false;
        }
        $keys = array_keys($reference);
        sort($keys);

        return $keys === ['businessVersion', 'recordId', 'recordType']
            && $reference['recordType'] === $type
            && Str::isUuid($reference['recordId'] ?? null)
            && $this->positiveInteger($reference['businessVersion'] ?? null);
    }

    private function positiveInteger(mixed $value): bool
    {
        return is_int($value) && $value > 0;
    }

    /**
     * @param  list<string>  $expected
     */
    private function hasKeys(mixed $value, array $expected): bool
    {
        if (! is_array($value)) {
            return false;
        }
        $keys = array_keys($value);
        sort($keys);
        sort($expected);

        return $keys === $expected;
    }

    private function isTimestamp(mixed $value): bool
    {
        if (! is_string($value) || $value === '') {
            return false;
        }
        try {
            Carbon::parse($value);

            return true;
        } catch (Throwable) {
            return false;
        }
    }
}
