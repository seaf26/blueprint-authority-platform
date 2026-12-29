<?php

namespace App\Modules\Penalties\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowEventInbox;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;
use App\Modules\Site\Repositories\Contracts\ManualNcrDeadlineSourceReader;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Retains an exact overdue manual-NCR deadline source without creating a liability decision. */
final readonly class RecordNcrDeadlinePenaltyCandidateSource implements WorkflowOutboxConsumer
{
    private const CONSUMER_ID = 'penalties.manual-ncr-deadline-source.v1';

    public function __construct(
        private WorkflowEventInbox $inbox,
        private ManualNcrDeadlineSourceReader $siteSources,
    ) {}

    public function eventTypes(): array
    {
        return ['site.ncr.response-deadline-candidate.recorded'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        return $event->eventType === 'site.ncr.response-deadline-candidate.recorded' && $event->schemaVersion === 1;
    }

    public function consume(WorkflowOutboxMessagePublished $event): void
    {
        if (! $this->supports($event)) {
            return;
        }
        $source = $this->parse($event);
        if ($source === null || ! $this->siteSources->matchesManualNcrDeadlineSource($source)) {
            throw new \UnexpectedValueException('NCR deadline candidate source event does not match its v1 contract.');
        }

        $eventReplay = DB::table('penalty_ncr_deadline_candidate_sources')
            ->where('source_event_id', $event->eventId)
            ->value('source_payload_sha256');
        if (is_string($eventReplay)) {
            if (! hash_equals($eventReplay, $source['source_payload_sha256'])) {
                throw new \UnexpectedValueException('An NCR deadline source event ID was replayed with different immutable facts.');
            }

            return;
        }

        $this->inbox->consume(self::CONSUMER_ID, $event->eventId, function () use ($event, $source): void {
            $existing = DB::table('penalty_ncr_deadline_candidate_sources')
                ->where('deadline_record_type', $source['deadline_record_type'])
                ->where('deadline_record_id', $source['deadline_record_id'])
                ->where('deadline_business_version', $source['deadline_business_version'])
                ->first(['source_event_id', 'source_payload_sha256']);
            if ($existing !== null) {
                if ($existing->source_event_id !== $event->eventId || ! hash_equals($existing->source_payload_sha256, $source['source_payload_sha256'])) {
                    throw new \UnexpectedValueException('An NCR deadline source was replayed with different immutable facts.');
                }

                return;
            }

            DB::table('penalty_ncr_deadline_candidate_sources')->insert([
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
        $ncrRef = is_array($facts) ? ($facts['ncrRef'] ?? null) : null;
        $deadlineRef = is_array($facts) ? ($facts['deadlineRef'] ?? null) : null;
        $producer = $envelope['producer'] ?? null;

        if ($event->aggregateType !== 'site.manual-ncr-deadline'
            || ! Str::isUuid($event->eventId)
            || ! $this->hasKeys($envelope, ['eventId', 'eventType', 'schemaVersion', 'producer', 'source', 'scope', 'occurredAt', 'recordedAt', 'payload'])
            || ! is_array($scope) || ! $this->hasKeys($scope, ['projectId', 'companyId', 'contractId'])
            || ! is_array($producer) || ! $this->hasKeys($producer, ['module', 'version'])
            || ($producer['module'] ?? null) !== 'site-contract' || ($producer['version'] ?? null) !== '1.0.0'
            || ($envelope['eventId'] ?? null) !== $event->eventId
            || ($envelope['eventType'] ?? null) !== $event->eventType
            || ($envelope['schemaVersion'] ?? null) !== $event->schemaVersion
            || ! is_array($sourceRef) || ! $this->hasDeadlineReference($sourceRef)
            || ! is_array($facts) || ! $this->hasKeys($facts, ['kind', 'ncrRef', 'deadlineRef', 'contractBusinessVersion', 'origin', 'severity', 'originalDeadlineAt', 'effectiveDeadlineAt', 'overdueDetectedAt'])
            || ($facts['kind'] ?? null) !== 'manual-ncr-response-deadline-candidate'
            || ! is_array($ncrRef) || ! $this->hasReference($ncrRef, 'ncr')
            || ! is_array($deadlineRef) || ! $this->hasDeadlineReference($deadlineRef)
            || $sourceRef !== $deadlineRef
            || ! Str::isUuid($scope['projectId'] ?? null)
            || ! Str::isUuid($scope['companyId'] ?? null)
            || ! Str::isUuid($scope['contractId'] ?? null)
            || $event->scopeProjectId !== $scope['projectId']
            || $event->scopeCompanyId !== $scope['companyId']
            || $ncrRef['recordId'] !== $event->aggregateId
            || ! $this->positiveInteger($facts['contractBusinessVersion'] ?? null)
            || ($facts['origin'] ?? null) !== 'manual'
            || ! is_string($facts['severity'] ?? null) || $facts['severity'] === ''
            || ! $this->isTimestamp($facts['originalDeadlineAt'] ?? null)
            || ! $this->isTimestamp($facts['effectiveDeadlineAt'] ?? null)
            || ! $this->isTimestamp($facts['overdueDetectedAt'] ?? null)
            || ! $this->isTimestamp($envelope['recordedAt'] ?? null)
            || ! $this->isTimestamp($event->occurredAt)
            || ! Carbon::parse($event->occurredAt)->equalTo(Carbon::parse($facts['overdueDetectedAt']))
            || ! Carbon::parse($envelope['recordedAt'])->equalTo(Carbon::parse($facts['overdueDetectedAt']))
            || ! Carbon::parse($facts['effectiveDeadlineAt'])->lessThan(Carbon::parse($facts['overdueDetectedAt']))) {
            return null;
        }

        return [
            'project_id' => $scope['projectId'],
            'company_id' => $scope['companyId'],
            'contract_id' => $scope['contractId'],
            'ncr_record_id' => $ncrRef['recordId'],
            'ncr_business_version' => $ncrRef['businessVersion'],
            'deadline_record_type' => $deadlineRef['recordType'],
            'deadline_record_id' => $deadlineRef['recordId'],
            'deadline_business_version' => $deadlineRef['businessVersion'],
            'contract_business_version' => $facts['contractBusinessVersion'],
            'severity' => $facts['severity'],
            'original_deadline_at' => Carbon::parse($facts['originalDeadlineAt']),
            'effective_deadline_at' => Carbon::parse($facts['effectiveDeadlineAt']),
            'overdue_detected_at' => Carbon::parse($facts['overdueDetectedAt']),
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

    private function hasReference(mixed $reference, string $recordType): bool
    {
        if (! is_array($reference) || ! $this->hasKeys($reference, ['recordType', 'recordId', 'businessVersion'])) {
            return false;
        }

        return $reference['recordType'] === $recordType
            && Str::isUuid($reference['recordId'] ?? null)
            && $this->positiveInteger($reference['businessVersion'] ?? null);
    }

    private function hasDeadlineReference(mixed $reference): bool
    {
        return is_array($reference)
            && isset($reference['recordType'])
            && in_array($reference['recordType'], ['ncr-deadline', 'ncr-deadline-revision'], true)
            && $this->hasReference($reference, $reference['recordType']);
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

    private function positiveInteger(mixed $value): bool
    {
        return is_int($value) && $value > 0;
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
