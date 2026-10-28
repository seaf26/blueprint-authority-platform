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
                    // A command replay is the original reservation result, even after the aggregate advances.
                    'status' => 'awaiting_evidence',
                    'record_version' => 1,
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
    public function recordChange(array $change): void
    {
        $occurredAt = now();
        $eventId = (string) Str::uuid();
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
    }

    /** @return array<string, mixed> */
    private function revisionResult(DesignDrawingRevision $revision): array
    {
        return [
            'revision_id' => $revision->id,
            'drawing_id' => $revision->drawing_id,
            'revision_code' => $revision->revision_code,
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
