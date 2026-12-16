<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignDecisionRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentDesignDecisionRepository implements DesignDecisionRepository
{
    public function pendingCeoDecisionRevisions(string $projectId): array
    {
        return DB::table('design_drawing_revisions as revisions')
            ->join('design_drawings as drawings', function ($join) use ($projectId): void {
                $join->on('drawings.id', '=', 'revisions.drawing_id')
                    ->where('drawings.project_id', '=', $projectId)
                    ->whereNull('drawings.removed_at');
            })
            ->join('design_revision_signoffs as signoffs', function ($join) use ($projectId): void {
                $join->on('signoffs.revision_id', '=', 'revisions.id')
                    ->where('signoffs.project_id', '=', $projectId)
                    ->whereColumn('signoffs.drawing_id', 'revisions.drawing_id')
                    ->whereColumn('signoffs.result_business_version', 'revisions.business_revision')
                    ->whereColumn('signoffs.result_record_version', 'revisions.record_version');
            })
            ->leftJoin('design_revision_ceo_decisions as decisions', function ($join) use ($projectId): void {
                $join->on('decisions.revision_id', '=', 'revisions.id')
                    ->where('decisions.project_id', '=', $projectId)
                    ->whereColumn('decisions.drawing_id', 'revisions.drawing_id');
            })
            ->where('revisions.project_id', $projectId)
            ->where('revisions.status', 'pending-ceo-approval')
            ->whereNull('decisions.id')
            ->orderBy('signoffs.recorded_at')
            ->orderBy('revisions.id')
            ->get([
                'revisions.id as revision_id', 'revisions.project_id', 'revisions.drawing_id',
                'revisions.discipline', 'revisions.revision_code', 'revisions.business_revision',
                'revisions.record_version', 'drawings.drawing_number', 'drawings.title as drawing_title',
                'signoffs.id as signoff_record_id', 'signoffs.signed_by_customer_account_id',
                'signoffs.source_business_version as signoff_source_business_version', 'signoffs.recorded_at as signed_off_at',
            ])
            ->map(static fn (object $row): array => (array) $row)
            ->all();
    }

    public function revisionForProject(string $projectId, string $drawingId, string $revisionId, bool $forUpdate = false): ?array
    {
        $query = DB::table('design_drawing_revisions as revisions')
            ->join('design_drawings as drawings', 'drawings.id', '=', 'revisions.drawing_id')
            ->where('revisions.project_id', $projectId)
            ->where('revisions.drawing_id', $drawingId)
            ->where('revisions.id', $revisionId)
            ->where('drawings.project_id', $projectId);
        if ($forUpdate) {
            $query->lockForUpdate();
        }
        $row = $query->first([
            'revisions.id', 'revisions.project_id', 'revisions.drawing_id', 'revisions.discipline',
            'revisions.status', 'revisions.record_version', 'revisions.business_revision', 'revisions.file_version_id',
        ]);

        return $row === null ? null : (array) $row;
    }

    public function submissionForRevision(string $projectId, string $drawingId, string $revisionId, bool $forUpdate = false): ?array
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

    public function hasOpenMajorComments(string $drawingId): bool
    {
        return DB::table('design_comments')
            ->where('drawing_id', $drawingId)
            ->where('classification', 'major')
            ->where('state', '!=', 'closed')
            ->exists();
    }

    public function signoffCommand(string $commandId): ?array
    {
        $row = DB::table('design_revision_signoffs')->where('command_id', $commandId)->first();
        if ($row === null) {
            return null;
        }

        return [
            'fingerprint' => $row->command_fingerprint,
            'actor_id' => $row->signed_by_customer_account_id,
            'result' => json_decode($row->result, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    public function signoffExists(string $revisionId): bool
    {
        return DB::table('design_revision_signoffs')->where('revision_id', $revisionId)->exists();
    }

    public function signoffForRevision(string $revisionId): ?array
    {
        $row = DB::table('design_revision_signoffs')->where('revision_id', $revisionId)->first([
            'signed_by_customer_account_id', 'source_business_version',
        ]);
        if ($row === null) {
            return null;
        }

        return [
            'signed_by_customer_account_id' => $row->signed_by_customer_account_id,
            'source_business_version' => (int) $row->source_business_version,
        ];
    }

    public function ceoDecisionCommand(string $commandId): ?array
    {
        $row = DB::table('design_revision_ceo_decisions')->where('command_id', $commandId)->first();
        if ($row === null) {
            return null;
        }

        return [
            'fingerprint' => $row->command_fingerprint,
            'actor_id' => $row->decided_by_customer_account_id,
            'result' => json_decode($row->result, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    public function ceoDecisionExists(string $revisionId): bool
    {
        return DB::table('design_revision_ceo_decisions')->where('revision_id', $revisionId)->exists();
    }

    public function ceoDecisionNoticeSource(string $projectId, string $revisionId): ?array
    {
        $row = DB::table('design_revision_ceo_decisions as decisions')
            ->join('design_drawing_revisions as revisions', function ($join): void {
                $join->on('revisions.id', '=', 'decisions.revision_id')
                    ->on('revisions.project_id', '=', 'decisions.project_id')
                    ->on('revisions.drawing_id', '=', 'decisions.drawing_id');
            })
            ->join('design_drawing_submissions as submissions', function ($join): void {
                $join->on('submissions.revision_id', '=', 'revisions.id')
                    ->on('submissions.project_id', '=', 'revisions.project_id')
                    ->on('submissions.drawing_id', '=', 'revisions.drawing_id');
            })
            ->where('decisions.project_id', $projectId)
            ->where('decisions.revision_id', $revisionId)
            ->first([
                'decisions.id as decision_id', 'decisions.decision', 'decisions.source_business_version',
                'decisions.result_record_version', 'decisions.result', 'revisions.drawing_id',
                'revisions.discipline', 'revisions.business_revision', 'revisions.record_version',
                'revisions.file_version_id', 'submissions.business_version as submitted_business_version',
                'submissions.file_version_id as submitted_file_version_id',
                'submissions.submitted_by_customer_account_id', 'submissions.company_id as submitted_by_company_id',
            ]);

        if ($row === null) {
            return null;
        }

        $result = json_decode($row->result, true);

        return [
            'decision_id' => $row->decision_id,
            'decision' => $row->decision,
            'source_business_version' => (int) $row->source_business_version,
            'result_record_version' => (int) $row->result_record_version,
            'event_id' => is_array($result) && is_array($result['result'] ?? null) && is_string($result['result']['eventId'] ?? null)
                ? $result['result']['eventId']
                : null,
            'drawing_id' => $row->drawing_id,
            'discipline' => $row->discipline,
            'business_revision' => (int) $row->business_revision,
            'record_version' => (int) $row->record_version,
            'file_version_id' => $row->file_version_id,
            'submitted_business_version' => (int) $row->submitted_business_version,
            'submitted_file_version_id' => $row->submitted_file_version_id,
            'submitted_by_customer_account_id' => $row->submitted_by_customer_account_id,
            'submitted_by_company_id' => $row->submitted_by_company_id,
        ];
    }

    public function decisionHistoriesForRevisions(string $projectId, string $drawingId, array $revisionIds): array
    {
        $history = [];
        foreach ($revisionIds as $revisionId) {
            $history[$revisionId] = ['technical_signoff' => null, 'ceo_decision' => null];
        }
        if ($revisionIds === []) {
            return $history;
        }

        foreach (DB::table('design_revision_signoffs')
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->whereIn('revision_id', $revisionIds)
            ->get([
                'id', 'revision_id', 'signed_by_customer_account_id', 'source_business_version',
                'result_business_version', 'result_record_version', 'recorded_at',
            ]) as $row) {
            $history[$row->revision_id]['technical_signoff'] = [
                'record_id' => $row->id,
                'revision_id' => $row->revision_id,
                'signed_by_customer_account_id' => $row->signed_by_customer_account_id,
                'source_business_version' => (int) $row->source_business_version,
                'result_business_version' => (int) $row->result_business_version,
                'result_record_version' => (int) $row->result_record_version,
                'recorded_at' => $row->recorded_at,
            ];
        }

        foreach (DB::table('design_revision_ceo_decisions')
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->whereIn('revision_id', $revisionIds)
            ->get([
                'id', 'revision_id', 'technical_signer_customer_account_id', 'decided_by_customer_account_id',
                'decision', 'reason', 'source_business_version', 'result_record_version', 'decided_at',
            ]) as $row) {
            $history[$row->revision_id]['ceo_decision'] = [
                'record_id' => $row->id,
                'revision_id' => $row->revision_id,
                'technical_signer_customer_account_id' => $row->technical_signer_customer_account_id,
                'decided_by_customer_account_id' => $row->decided_by_customer_account_id,
                'decision' => $row->decision,
                'reason' => $row->reason,
                'source_business_version' => (int) $row->source_business_version,
                'result_record_version' => (int) $row->result_record_version,
                'decided_at' => $row->decided_at,
            ];
        }

        return $history;
    }

    public function recordSignoff(array $facts): array
    {
        $at = now();
        $record = $facts['revision'];
        $sourceBusinessVersion = (int) $record['business_revision'];
        $resultBusinessVersion = $sourceBusinessVersion + 1;
        $resultRecordVersion = (int) $record['record_version'] + 1;
        $eventId = (string) Str::uuid();
        $result = [
            'outcome' => 'committed',
            'result' => ['resultId' => (string) Str::uuid(), 'eventId' => $eventId],
            'record' => [
                'recordType' => 'design.drawing-revision',
                'recordId' => $record['id'],
                'businessVersion' => $resultBusinessVersion,
            ],
            'versions' => [
                'businessVersion' => $resultBusinessVersion,
                'concurrencyVersion' => $resultRecordVersion,
            ],
        ];

        DB::table('design_drawing_revisions')
            ->where('id', $record['id'])
            ->where('record_version', $record['record_version'])
            ->update([
                'status' => 'pending-ceo-approval',
                'record_version' => $resultRecordVersion,
                'business_revision' => $resultBusinessVersion,
                'updated_at' => $at,
            ]);
        DB::table('design_revision_signoffs')->insert([
            'id' => (string) Str::uuid(),
            'project_id' => $facts['project_id'],
            'drawing_id' => $record['drawing_id'],
            'revision_id' => $record['id'],
            'owner_company_id' => $facts['company_id'],
            'signed_by_customer_account_id' => $facts['actor_id'],
            'source_business_version' => $sourceBusinessVersion,
            'result_business_version' => $resultBusinessVersion,
            'result_record_version' => $resultRecordVersion,
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'recorded_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        $source = ['recordType' => 'design.drawing-revision', 'recordId' => $record['id'], 'businessVersion' => $resultBusinessVersion];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'],
            'source' => $source,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => 'owner-technical-reviewer'],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'design.signoff.record', 'result' => $source, 'evidenceRefs' => []],
        ];
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'design.signoff.record',
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $record['id'],
            'metadata' => json_encode(['source_business_version' => $sourceBusinessVersion, 'result_business_version' => $resultBusinessVersion], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.drawing-revision',
            'aggregate_id' => $record['id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        $notificationId = (string) Str::uuid();
        $notification = [
            'eventId' => $notificationId,
            'eventType' => 'workflow.notification.requested',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '1.0.0'],
            'source' => ['recordType' => 'design.drawing-revision', 'recordId' => $record['id'], 'businessVersion' => $sourceBusinessVersion],
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => 'owner-technical-reviewer'],
            'correlationId' => $event['correlationId'],
            'causationId' => $facts['command_id'],
            'payload' => [
                'kind' => 'workflow-notification',
                'requiredAction' => 'design.ceo-decision',
                'sourceRecord' => ['recordType' => 'design.drawing-revision', 'recordId' => $record['id'], 'businessVersion' => $sourceBusinessVersion],
            ],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $notificationId,
            'event_type' => 'workflow.notification.requested',
            'schema_version' => 2,
            'aggregate_type' => 'design.drawing-revision',
            'aggregate_id' => $record['id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($notification, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        return $result;
    }

    public function recordCeoDecision(array $facts): array
    {
        $at = now();
        $record = $facts['revision'];
        $resultRecordVersion = (int) $record['record_version'] + 1;
        $eventId = (string) Str::uuid();
        $source = [
            'recordType' => 'design.drawing-revision',
            'recordId' => $record['id'],
            'businessVersion' => (int) $record['business_revision'],
        ];
        $result = [
            'outcome' => 'committed',
            'result' => ['resultId' => (string) Str::uuid(), 'eventId' => $eventId],
            'record' => $source,
            'versions' => [
                'businessVersion' => (int) $record['business_revision'],
                'concurrencyVersion' => $resultRecordVersion,
            ],
        ];

        DB::table('design_drawing_revisions')
            ->where('id', $record['id'])
            ->where('record_version', $record['record_version'])
            ->update([
                'status' => $facts['decision'],
                'record_version' => $resultRecordVersion,
                'updated_at' => $at,
            ]);
        DB::table('design_revision_ceo_decisions')->insert([
            'id' => (string) Str::uuid(),
            'project_id' => $facts['project_id'],
            'drawing_id' => $record['drawing_id'],
            'revision_id' => $record['id'],
            'owner_company_id' => $facts['company_id'],
            'technical_signer_customer_account_id' => $facts['technical_signer_id'],
            'decided_by_customer_account_id' => $facts['actor_id'],
            'decision' => $facts['decision'],
            'reason' => $facts['reason'],
            'source_business_version' => (int) $record['business_revision'],
            'result_record_version' => $resultRecordVersion,
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'decided_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        $transition = 'design.ceo.'.($facts['decision'] === 'approved' ? 'approve' : 'reject');
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '1.0.0'],
            'source' => $source,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => 'owner-ceo'],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $source, 'evidenceRefs' => []],
        ];
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $transition,
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $record['id'],
            'metadata' => json_encode([
                'decision' => $facts['decision'],
                'reason' => $facts['reason'],
                'technical_signer_customer_account_id' => $facts['technical_signer_id'],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.drawing-revision',
            'aggregate_id' => $record['id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        if ($facts['decision'] === 'rejected') {
            $notificationId = (string) Str::uuid();
            $notification = [
                'eventId' => $notificationId,
                'eventType' => 'workflow.notification.requested',
                'schemaVersion' => 2,
                'producer' => ['name' => 'design', 'version' => '1.0.0'],
                'source' => $source,
                'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
                'occurredAt' => $at->toISOString(),
                'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => 'owner-ceo'],
                'correlationId' => $event['correlationId'],
                'causationId' => $facts['command_id'],
                'payload' => [
                    'kind' => 'workflow-notification',
                    'requiredAction' => 'design.revise-rejected-drawing',
                    'sourceRecord' => $source,
                ],
            ];
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $notificationId,
                'event_type' => 'workflow.notification.requested',
                'schema_version' => 2,
                'aggregate_type' => 'design.drawing-revision',
                'aggregate_id' => $record['id'],
                'scope_company_id' => $facts['company_id'],
                'scope_project_id' => $facts['project_id'],
                'payload' => json_encode($notification, JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
        }

        return $result;
    }
}
