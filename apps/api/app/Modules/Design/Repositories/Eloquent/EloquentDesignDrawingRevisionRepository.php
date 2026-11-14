<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Models\DesignDrawingRevision;
use App\Modules\Design\Models\DesignRevisionReservation;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentDesignDrawingRevisionRepository implements DesignDrawingRevisionRepository
{
    public function findCommand(string $commandId): ?array
    {
        $reservation = DesignRevisionReservation::query()->where('command_id', $commandId)->first();
        if ($reservation !== null) {
            return [
                'record_id' => $reservation->id,
                'command_fingerprint' => $reservation->command_fingerprint,
                'record' => [
                    'revision_id' => $reservation->id,
                    'drawing_id' => $reservation->drawing_id,
                    'revision_code' => $reservation->revision_code,
                    'supersedes_revision_id' => $reservation->supersedes_revision_id,
                    // A command replay is the original reservation result, even after the aggregate advances.
                    'status' => 'awaiting_evidence',
                    'record_version' => 1,
                    'evidence_uploader_actor_id' => null,
                    'evidence_uploaded_at' => null,
                ],
            ];
        }

        $revision = DesignDrawingRevision::query()->where('command_id', $commandId)->first();
        if ($revision === null) {
            return null;
        }

        return [
            'record_id' => $revision->id,
            'command_fingerprint' => $revision->command_fingerprint,
            'record' => $this->revisionResult($revision),
        ];
    }

    public function findReservationForUpdate(string $drawingId, string $normalizedCode): ?DesignRevisionReservation
    {
        return DesignRevisionReservation::query()
            ->where('drawing_id', $drawingId)
            ->where('revision_code_normalized', $normalizedCode)
            ->lockForUpdate()
            ->first();
    }

    public function lockUnsupersededRevisionForDrawing(string $projectId, string $drawingId, string $revisionId, ?string $exceptReservationId = null): bool
    {
        $revision = DesignDrawingRevision::query()
            ->whereKey($revisionId)
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->lockForUpdate()
            ->first();
        if ($revision === null) {
            return false;
        }

        $hasSuccessor = DesignDrawingRevision::query()->where('supersedes_revision_id', $revisionId)->exists();
        $reservation = DesignRevisionReservation::query()->where('supersedes_revision_id', $revisionId)->where('status', 'reserved');
        if ($exceptReservationId !== null) {
            $reservation->where('id', '!=', $exceptReservationId);
        }

        return ! $hasSuccessor && ! $reservation->exists();
    }

    public function findReservationByIdForUpdate(string $revisionId, string $drawingId): ?DesignRevisionReservation
    {
        return DesignRevisionReservation::query()
            ->whereKey($revisionId)
            ->where('drawing_id', $drawingId)
            ->lockForUpdate()
            ->first();
    }

    public function findReservationById(string $revisionId, string $drawingId): ?DesignRevisionReservation
    {
        return DesignRevisionReservation::query()
            ->whereKey($revisionId)
            ->where('drawing_id', $drawingId)
            ->first();
    }

    public function findByIdForUpdate(string $projectId, string $revisionId): ?DesignDrawingRevision
    {
        return DesignDrawingRevision::query()
            ->whereKey($revisionId)
            ->where('project_id', $projectId)
            ->lockForUpdate()
            ->first();
    }

    public function findForDrawing(string $projectId, string $drawingId, string $revisionId): ?DesignDrawingRevision
    {
        return DesignDrawingRevision::query()
            ->whereKey($revisionId)
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->first();
    }

    public function findSubmissionByCommand(string $commandId): ?array
    {
        $row = DB::table('design_drawing_submissions')->where('command_id', $commandId)->first();

        return $row === null ? null : (array) $row;
    }

    public function findSubmissionForRevision(string $projectId, string $drawingId, string $revisionId, bool $forUpdate = false): ?array
    {
        $query = DB::table('design_drawing_submissions')
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->where('revision_id', $revisionId);
        if ($forUpdate) {
            $query->lockForUpdate();
        }
        $row = $query->first();

        return $row === null ? null : (array) $row;
    }

    /**
     * @param  array<string, mixed>  $submission
     * @param  array<string, mixed>  $expected
     */
    public function submissionHasExactRecordedSources(array $submission, array $expected): bool
    {
        $auditRows = DB::table('design_audits')
            ->where('action', 'design.drawing.submit')
            ->where('project_id', $expected['project_id'])
            ->where('record_id', $expected['revision_id'])
            ->get();
        if ($auditRows->count() !== 1) {
            return false;
        }
        $audit = $auditRows->first();
        try {
            $auditMetadata = json_decode((string) $audit->metadata, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return false;
        }
        if (! is_array($auditMetadata)
            || ($audit->actor_customer_account_id ?? null) !== $expected['actor_id']
            || ($audit->company_id ?? null) !== $expected['company_id']
            || ($auditMetadata['submission_id'] ?? null) !== ($submission['id'] ?? null)
            || ($auditMetadata['file_version_id'] ?? null) !== $expected['file_version_id']) {
            return false;
        }

        $outboxRows = DB::table('outbox_messages')->where('event_id', $submission['event_id'])->get();
        if ($outboxRows->count() !== 1) {
            return false;
        }
        $outbox = $outboxRows->first();
        try {
            $event = json_decode((string) $outbox->payload, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return false;
        }

        $record = [
            'recordType' => 'design.drawing-revision',
            'recordId' => $expected['revision_id'],
            'businessVersion' => (int) $expected['business_version'],
        ];
        $requiredEventKeys = ['eventId', 'eventType', 'schemaVersion', 'producer', 'source', 'scope', 'occurredAt', 'recordedAt', 'attribution', 'correlationId', 'causationId', 'payload'];
        if (! is_array($event)) {
            return false;
        }
        $eventKeys = array_keys($event);
        sort($eventKeys);
        sort($requiredEventKeys);

        return $eventKeys === $requiredEventKeys
            && ($outbox->event_type ?? null) === 'workflow.transition.committed'
            && (int) ($outbox->schema_version ?? 0) === 2
            && ($outbox->aggregate_type ?? null) === 'design.drawing-revision'
            && ($outbox->aggregate_id ?? null) === $expected['revision_id']
            && ($outbox->scope_company_id ?? null) === $expected['company_id']
            && ($outbox->scope_project_id ?? null) === $expected['project_id']
            && ($event['eventId'] ?? null) === $submission['event_id']
            && ($event['eventType'] ?? null) === 'workflow.transition.committed'
            && (int) ($event['schemaVersion'] ?? 0) === 2
            && $this->sameJsonObject($event['producer'] ?? null, ['name' => 'blueprint-authority-api', 'version' => '0.1.0'])
            && $this->sameJsonObject($event['source'] ?? null, $record)
            && $this->sameJsonObject($event['scope'] ?? null, ['projectId' => $expected['project_id']])
            && is_string($event['occurredAt'] ?? null)
            && $event['occurredAt'] === ($event['recordedAt'] ?? null)
            && $this->sameJsonObject($event['attribution'] ?? null, [
                'actorId' => $expected['actor_id'],
                'organisationId' => $expected['company_id'],
                'roleReference' => $expected['role_reference'],
            ])
            && is_string($event['correlationId'] ?? null)
            && Str::isUuid($event['correlationId'])
            && ($event['causationId'] ?? null) === $expected['command_id']
            && $this->sameJsonObject($event['payload'] ?? null, [
                'kind' => 'workflow-transition',
                'transition' => 'design.drawing.submit',
                'result' => $record,
                'evidenceRefs' => [$expected['evidence_ref']],
            ]);
    }

    /** @param array<string, mixed> $expected */
    private function sameJsonObject(mixed $actual, array $expected): bool
    {
        if (! is_array($actual)) {
            return false;
        }

        return $this->normalizeJsonArray($actual) === $this->normalizeJsonArray($expected);
    }

    /** @param array<array-key, mixed> $value
     * @return array<array-key, mixed>
     */
    private function normalizeJsonArray(array $value): array
    {
        if (! array_is_list($value)) {
            ksort($value);
        }

        foreach ($value as $key => $item) {
            if (is_array($item)) {
                $value[$key] = $this->normalizeJsonArray($item);
            }
        }

        return $value;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    public function createSubmission(array $attributes): array
    {
        $id = $attributes['id'] ?? (string) Str::uuid();
        DB::table('design_drawing_submissions')->insert(array_merge($attributes, ['submitted_at' => now()]));

        return (array) DB::table('design_drawing_submissions')->where('id', $id)->first();
    }

    /** @param array{id:string,action:string,actor_customer_account_id:string,company_id:string,project_id:string,record_id:string,metadata:array<string,mixed>,occurred_at:mixed} $audit */
    public function recordEvidenceDeliveryAudit(array $audit): void
    {
        DB::table('design_audits')->insert([
            'id' => $audit['id'],
            'action' => $audit['action'],
            'actor_customer_account_id' => $audit['actor_customer_account_id'],
            'company_id' => $audit['company_id'],
            'project_id' => $audit['project_id'],
            'record_id' => $audit['record_id'],
            'metadata' => json_encode($audit['metadata'], JSON_THROW_ON_ERROR),
            'occurred_at' => $audit['occurred_at'],
            'created_at' => $audit['occurred_at'],
        ]);
    }

    public function listOpenReservations(string $projectId, string $drawingId): array
    {
        return DesignRevisionReservation::query()
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->where('status', 'reserved')
            ->orderBy('reserved_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    public function listForDrawing(string $projectId, string $drawingId): array
    {
        return DesignDrawingRevision::query()
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->orderBy('recorded_at')
            ->orderBy('id')
            ->get()
            ->all();
    }

    /** @param array<string, mixed> $attributes */
    public function reserve(array $attributes): DesignRevisionReservation
    {
        return DesignRevisionReservation::query()->create($attributes);
    }

    public function consume(DesignRevisionReservation $reservation): void
    {
        $reservation->forceFill([
            'status' => 'consumed',
            'record_version' => ((int) $reservation->record_version) + 1,
        ])->save();
    }

    /** @param array<string, mixed> $attributes */
    public function createRevision(array $attributes): DesignDrawingRevision
    {
        return DesignDrawingRevision::query()->create($attributes);
    }

    /** @param array<string, mixed> $change */
    public function recordChange(array $change): string
    {
        $occurredAt = now();
        $eventId = $change['event_id'] ?? (string) Str::uuid();
        $result = [
            'recordType' => 'design.drawing-revision',
            'recordId' => $change['record_id'],
            'businessVersion' => $change['business_version'],
        ];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'blueprint-authority-api', 'version' => '0.1.0'],
            'source' => $result,
            'scope' => ['projectId' => $change['project_id']],
            'occurredAt' => $occurredAt->toISOString(),
            'recordedAt' => $occurredAt->toISOString(),
            'attribution' => [
                'actorId' => $change['actor_id'],
                'organisationId' => $change['company_id'],
                'roleReference' => $change['role_reference'],
            ],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $change['command_id'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => $change['transition'],
                'result' => $result,
                'evidenceRefs' => $change['evidence_refs'],
            ],
        ];

        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $change['transition'],
            'actor_customer_account_id' => $change['actor_id'],
            'company_id' => $change['company_id'],
            'project_id' => $change['project_id'],
            'record_id' => $change['record_id'],
            'metadata' => json_encode($change['metadata'], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
        ]);

        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.drawing-revision',
            'aggregate_id' => $change['record_id'],
            'scope_company_id' => $change['company_id'],
            'scope_project_id' => $change['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);

        return $eventId;
    }

    /** @return array<string, mixed> */
    private function revisionResult(DesignDrawingRevision $revision): array
    {
        return [
            'revision_id' => $revision->id,
            'drawing_id' => $revision->drawing_id,
            'revision_code' => $revision->revision_code,
            'supersedes_revision_id' => $revision->supersedes_revision_id,
            'status' => $revision->status,
            'file_version_id' => $revision->file_version_id,
            'evidence_ref' => $revision->evidence_ref,
            'evidence_uploader_actor_id' => $revision->evidence_uploader_actor_id,
            'evidence_uploaded_at' => $revision->getRawOriginal('evidence_uploaded_at') === null
                ? null
                : CarbonImmutable::parse((string) $revision->getRawOriginal('evidence_uploaded_at'))->toIso8601String(),
            'record_version' => (int) $revision->record_version,
            'business_revision' => (int) $revision->business_revision,
        ];
    }
}
