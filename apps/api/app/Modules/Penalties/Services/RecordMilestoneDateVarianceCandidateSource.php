<?php

namespace App\Modules\Penalties\Services;

use App\Modules\Contracts\Repositories\Contracts\ReportedMilestoneVarianceSourceReader;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\Foundation\Services\WorkflowEventInbox;
use App\Modules\Foundation\Services\WorkflowOutboxConsumer;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/** Retains explicitly reported milestone date variance facts without interpreting penalty terms. */
final readonly class RecordMilestoneDateVarianceCandidateSource implements WorkflowOutboxConsumer
{
    private const CONSUMER_ID = 'penalties.programme-milestone-date-variance-source.v1';

    public function __construct(
        private WorkflowEventInbox $inbox,
        private ReportedMilestoneVarianceSourceReader $contractSources,
    ) {}

    public function eventTypes(): array
    {
        return ['contracts.programme.milestone-date-variance.recorded'];
    }

    public function supports(WorkflowOutboxMessagePublished $event): bool
    {
        return $event->eventType === 'contracts.programme.milestone-date-variance.recorded' && $event->schemaVersion === 1;
    }

    public function consume(WorkflowOutboxMessagePublished $event): void
    {
        if (! $this->supports($event)) {
            return;
        }

        $source = $this->parse($event);
        if ($source === null || ! $this->contractSources->matchesReportedMilestoneVariance($source, $event->payload['causationId'])) {
            throw new \UnexpectedValueException('Programme milestone date variance event does not match its v1 contract.');
        }

        $existingEvent = DB::table('penalty_milestone_date_variance_sources')
            ->where('source_event_id', $event->eventId)
            ->value('source_payload_sha256');
        if (is_string($existingEvent)) {
            if (! hash_equals($existingEvent, $source['source_payload_sha256'])) {
                throw new \UnexpectedValueException('A milestone variance event ID was replayed with changed facts.');
            }

            return;
        }

        $this->inbox->consume(self::CONSUMER_ID, $event->eventId, function () use ($event, $source): void {
            $existingSource = DB::table('penalty_milestone_date_variance_sources')
                ->where('report_record_id', $source['report_record_id'])
                ->where('activity_id', $source['activity_id'])
                ->first(['source_event_id', 'source_payload_sha256']);
            if ($existingSource !== null) {
                if ($existingSource->source_event_id !== $event->eventId || ! hash_equals($existingSource->source_payload_sha256, $source['source_payload_sha256'])) {
                    throw new \UnexpectedValueException('A milestone variance report/activity source was replayed with changed facts.');
                }

                return;
            }

            DB::table('penalty_milestone_date_variance_sources')->insert([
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
        $producer = $envelope['producer'] ?? null;
        $programmeRef = is_array($facts) ? ($facts['programmeRef'] ?? null) : null;
        $reportRef = is_array($facts) ? ($facts['reportRef'] ?? null) : null;

        if ($event->aggregateType !== 'contract.programme-milestone-variance'
            || ! Str::isUuid($event->eventId)
            || ! $this->hasKeys($envelope, ['eventId', 'eventType', 'schemaVersion', 'producer', 'source', 'scope', 'occurredAt', 'recordedAt', 'causationId', 'payload'])
            || ! is_array($producer) || ! $this->hasKeys($producer, ['module', 'version'])
            || ($producer['module'] ?? null) !== 'contracts' || ($producer['version'] ?? null) !== '1.0.0'
            || ($envelope['eventId'] ?? null) !== $event->eventId
            || ($envelope['eventType'] ?? null) !== $event->eventType
            || ($envelope['schemaVersion'] ?? null) !== $event->schemaVersion
            || ! is_string($envelope['causationId'] ?? null) || ! Str::isUuid($envelope['causationId'])
            || ! is_array($scope) || ! $this->hasKeys($scope, ['projectId', 'companyId', 'contractId'])
            || ! Str::isUuid($scope['projectId'] ?? null) || ! Str::isUuid($scope['companyId'] ?? null) || ! Str::isUuid($scope['contractId'] ?? null)
            || $event->scopeProjectId !== $scope['projectId'] || $event->scopeCompanyId !== $scope['companyId']
            || ! is_array($facts) || ! $this->hasKeys($facts, ['kind', 'programmeRef', 'reportRef', 'activityId', 'milestoneRef', 'plannedEnd', 'reportedActualEnd', 'weekEnding', 'correctionOfReportId'])
            || ($facts['kind'] ?? null) !== 'reported-milestone-date-variance-source'
            || ! is_array($sourceRef) || ! $this->hasReference($sourceRef, 'contract-weekly-progress-report')
            || ! is_array($reportRef) || ! $this->hasReference($reportRef, 'contract-weekly-progress-report')
            || ($reportRef['businessVersion'] ?? null) !== 1
            || ! is_array($programmeRef) || ! $this->hasReference($programmeRef, 'contract-programme')
            || $sourceRef !== $reportRef || $event->aggregateId !== $reportRef['recordId']
            || ! is_string($facts['activityId'] ?? null) || $facts['activityId'] === '' || mb_strlen($facts['activityId']) > 120
            || ! is_string($facts['milestoneRef'] ?? null) || trim($facts['milestoneRef']) === '' || mb_strlen($facts['milestoneRef']) > 200
            || ! $this->isDate($facts['plannedEnd'] ?? null) || ! $this->isDate($facts['reportedActualEnd'] ?? null) || ! $this->isDate($facts['weekEnding'] ?? null)
            || $facts['plannedEnd'] >= $facts['reportedActualEnd'] || $facts['reportedActualEnd'] > $facts['weekEnding']
            || (($facts['correctionOfReportId'] ?? null) !== null && ! Str::isUuid($facts['correctionOfReportId']))
            || ! $this->isTimestamp($envelope['occurredAt'] ?? null) || ! $this->isTimestamp($envelope['recordedAt'] ?? null)
            || ! $this->isTimestamp($event->occurredAt)
            || ! Carbon::parse($event->occurredAt)->equalTo(Carbon::parse($envelope['occurredAt']))
            || ! Carbon::parse($envelope['occurredAt'])->equalTo(Carbon::parse($envelope['recordedAt']))) {
            return null;
        }

        return [
            'project_id' => $scope['projectId'],
            'company_id' => $scope['companyId'],
            'contract_id' => $scope['contractId'],
            'programme_record_id' => $programmeRef['recordId'],
            'programme_business_version' => $programmeRef['businessVersion'],
            'report_record_id' => $reportRef['recordId'],
            'report_business_version' => $reportRef['businessVersion'],
            'activity_id' => $facts['activityId'],
            'milestone_ref' => $facts['milestoneRef'],
            'planned_end' => $facts['plannedEnd'],
            'reported_actual_end' => $facts['reportedActualEnd'],
            'week_ending' => $facts['weekEnding'],
            'correction_of_report_id' => $facts['correctionOfReportId'],
            'recorded_at' => Carbon::parse($envelope['recordedAt']),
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
        return is_array($reference)
            && $this->hasKeys($reference, ['recordType', 'recordId', 'businessVersion'])
            && $reference['recordType'] === $type
            && Str::isUuid($reference['recordId'] ?? null)
            && is_int($reference['businessVersion'] ?? null)
            && $reference['businessVersion'] > 0;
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

    private function isDate(mixed $value): bool
    {
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return false;
        }
        [$year, $month, $day] = array_map('intval', explode('-', $value));

        return checkdate($month, $day, $year);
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
