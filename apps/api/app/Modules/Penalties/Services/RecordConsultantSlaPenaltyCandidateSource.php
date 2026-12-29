<?php

namespace App\Modules\Penalties\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowEventInbox;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Stores exact Site breach source facts for review; it never creates a charge or liability. */
final readonly class RecordConsultantSlaPenaltyCandidateSource implements WorkflowOutboxConsumer
{
    private const CONSUMER_ID = 'penalties.consultant-sla-source.v1';

    public function __construct(private WorkflowEventInbox $inbox) {}

    public function eventTypes(): array
    {
        return ['site.inspection.consultant-breach.recorded'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        return $event->eventType === 'site.inspection.consultant-breach.recorded' && $event->schemaVersion === 1;
    }

    public function consume(WorkflowOutboxMessagePublished $event): void
    {
        if (! $this->supports($event)) {
            return;
        }

        $source = $this->parse($event);
        if ($source === null) {
            throw new \UnexpectedValueException('Consultant SLA breach source event does not match its v1 contract.');
        }

        $eventReplay = DB::table('penalty_candidate_source_events')
            ->where('source_event_id', $event->eventId)
            ->value('source_payload_sha256');
        if (is_string($eventReplay)) {
            if (! hash_equals($eventReplay, $source['source_payload_sha256'])) {
                throw new \UnexpectedValueException('A consultant SLA source event ID was replayed with different immutable facts.');
            }

            return;
        }

        $this->inbox->consume(self::CONSUMER_ID, $event->eventId, function () use ($event, $source): void {
            $existing = DB::table('penalty_candidate_source_events')
                ->where('source_record_type', $source['source_record_type'])
                ->where('source_record_id', $source['source_record_id'])
                ->where('source_business_version', $source['source_business_version'])
                ->first(['source_event_id', 'source_payload_sha256']);

            if ($existing !== null) {
                if ($existing->source_event_id !== $event->eventId || ! hash_equals($existing->source_payload_sha256, $source['source_payload_sha256'])) {
                    throw new \UnexpectedValueException('A consultant SLA breach source reference was replayed with different immutable facts.');
                }

                return;
            }

            DB::table('penalty_candidate_source_events')->insert([
                'source_event_id' => $event->eventId,
                ...$source,
                'created_at' => now(),
            ]);
        });
    }

    /** @return array<string,mixed>|null */
    private function parse(WorkflowOutboxMessagePublished $event): ?array
    {
        $payload = $event->payload;
        $scope = $payload['scope'] ?? null;
        $source = $payload['source'] ?? null;
        $facts = $payload['payload'] ?? null;
        $producer = $payload['producer'] ?? null;
        $evaluation = $payload['evaluation'] ?? null;
        $causation = $payload['causation'] ?? null;
        $inspection = is_array($facts) ? ($facts['irRef'] ?? null) : null;
        $breach = is_array($facts) ? ($facts['breachRef'] ?? null) : null;

        if ($event->aggregateType !== 'site.consultant-sla-breach'
            || ! Str::isUuid($event->eventId)
            || ! $this->hasExactKeys($payload, ['eventId', 'eventType', 'schemaVersion', 'producer', 'evaluation', 'source', 'scope', 'occurredAt', 'recordedAt', 'causation', 'payload'])
            || ! is_array($scope) || ! is_array($source) || ! is_array($facts)
            || ! is_array($producer) || ! $this->hasExactKeys($producer, ['module', 'version'])
            || ($producer['module'] ?? null) !== 'site-contract' || ($producer['version'] ?? null) !== '1.0.0'
            || ! is_array($evaluation) || ! $this->hasExactKeys($evaluation, ['kind', 'sourceContract', 'evaluatedAt'])
            || ($evaluation['kind'] ?? null) !== 'supplied-source-deadline-evaluation'
            || ($evaluation['sourceContract'] ?? null) !== 'site-contracts/v1'
            || ! is_array($causation) || ! $this->hasExactKeys($causation, ['kind', 'sourceRef'])
            || ($causation['kind'] ?? null) !== 'breach-recording'
            || ! $this->hasExactKeys($scope, ['projectId', 'companyId', 'contractId'])
            || ! $this->hasExactKeys($facts, ['kind', 'irRef', 'breachRef', 'submittedAt', 'originalDueAt', 'adjustedDueAt', 'escalationDueAt', 'responsibility'])
            || ($payload['eventId'] ?? null) !== $event->eventId
            || ($payload['eventType'] ?? null) !== $event->eventType
            || ($payload['schemaVersion'] ?? null) !== $event->schemaVersion
            || ($facts['kind'] ?? null) !== 'inspection-breach'
            || ($facts['responsibility'] ?? null) !== 'Consultant'
            || ! $this->hasExactReference($source, 'consultant-sla-breach')
            || ! $this->hasExactReference($breach, 'consultant-sla-breach')
            || ! $this->hasExactReference($inspection, 'inspection-request')
            || ! $this->hasExactReference($causation['sourceRef'] ?? null, 'inspection-request')
            || $source !== $breach
            || $causation['sourceRef'] !== $inspection
            || $event->aggregateId !== $source['recordId']
            || ! Str::isUuid($scope['companyId'])
            || $scope['companyId'] !== $event->scopeCompanyId
            || ! Str::isUuid($scope['projectId'] ?? null)
            || ! Str::isUuid($scope['contractId'] ?? null)
            || $event->scopeProjectId !== $scope['projectId']
            || ! $this->isTimestamp($facts['submittedAt'] ?? null)
            || ! $this->isTimestamp($facts['originalDueAt'] ?? null)
            || ! $this->isTimestamp($facts['adjustedDueAt'] ?? null)
            || ! $this->isTimestamp($facts['escalationDueAt'] ?? null)
            || ! $this->isTimestamp($evaluation['evaluatedAt'] ?? null)
            || ! $this->isTimestamp($payload['occurredAt'] ?? null)
            || ! $this->isTimestamp($payload['recordedAt'] ?? null)
            || ! $this->isTimestamp($event->occurredAt)
            || ! Carbon::parse($event->occurredAt)->equalTo(Carbon::parse($payload['occurredAt']))
            || ! Carbon::parse($event->occurredAt)->equalTo(Carbon::parse($facts['escalationDueAt']))
            || ! Carbon::parse($evaluation['evaluatedAt'])->equalTo(Carbon::parse($payload['recordedAt']))
            || Carbon::parse($facts['submittedAt'])->greaterThan(Carbon::parse($facts['originalDueAt']))
            || Carbon::parse($facts['originalDueAt'])->greaterThan(Carbon::parse($facts['adjustedDueAt']))
            || Carbon::parse($facts['adjustedDueAt'])->greaterThan(Carbon::parse($facts['escalationDueAt']))
            || Carbon::parse($facts['escalationDueAt'])->greaterThan(Carbon::parse($payload['recordedAt']))) {
            return null;
        }

        return [
            'project_id' => $scope['projectId'],
            'contract_id' => $scope['contractId'],
            'source_record_type' => 'site.consultant-sla-breach',
            'source_record_id' => $source['recordId'],
            'source_business_version' => $source['businessVersion'],
            'inspection_record_id' => $inspection['recordId'],
            'inspection_business_version' => $inspection['businessVersion'],
            'submitted_at' => Carbon::parse($facts['submittedAt']),
            'original_due_at' => Carbon::parse($facts['originalDueAt']),
            'adjusted_due_at' => Carbon::parse($facts['adjustedDueAt']),
            'escalation_due_at' => Carbon::parse($facts['escalationDueAt']),
            'source_occurred_at' => Carbon::parse($payload['occurredAt']),
            'source_recorded_at' => Carbon::parse($payload['recordedAt']),
            'source_payload_sha256' => hash('sha256', json_encode([
                'eventId' => $event->eventId,
                'eventType' => $event->eventType,
                'schemaVersion' => $event->schemaVersion,
                'aggregateType' => $event->aggregateType,
                'aggregateId' => $event->aggregateId,
                'scopeCompanyId' => $event->scopeCompanyId,
                'scopeProjectId' => $event->scopeProjectId,
                'outboxOccurredAt' => $event->occurredAt,
                'payload' => $payload,
            ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES)),
        ];
    }

    private function hasExactReference(mixed $reference, string $type): bool
    {
        if (! is_array($reference)) {
            return false;
        }
        $keys = array_keys($reference);
        sort($keys);

        return $keys === ['businessVersion', 'recordId', 'recordType']
            && $reference['recordType'] === $type
            && Str::isUuid($reference['recordId'] ?? null)
            && is_int($reference['businessVersion'] ?? null)
            && $reference['businessVersion'] > 0;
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

    /**
     * @param  list<string>  $keys
     */
    private function hasExactKeys(mixed $value, array $keys): bool
    {
        if (! is_array($value)) {
            return false;
        }
        $actual = array_keys($value);
        sort($actual);
        sort($keys);

        return $actual === $keys;
    }
}
