<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final readonly class EloquentDesignCommentRepository implements DesignCommentRepository
{
    public function revisionForProject(string $projectId, string $revisionId): ?array
    {
        $row = DB::table('design_drawing_revisions as revisions')
            ->join('design_drawings as drawings', 'drawings.id', '=', 'revisions.drawing_id')
            ->where('revisions.project_id', $projectId)
            ->where('revisions.id', $revisionId)
            ->where('drawings.project_id', $projectId)
            ->first([
                'revisions.id as revision_id', 'revisions.project_id', 'revisions.drawing_id',
                'revisions.discipline', 'revisions.business_revision', 'revisions.file_version_id',
                'revisions.recorded_by_customer_account_id', 'revisions.uploader_company_id',
                'drawings.drawing_number',
            ]);

        return $row === null ? null : (array) $row;
    }

    public function correctionRevisionCandidatesForComment(
        string $projectId,
        string $drawingId,
        string $discipline,
        string $excludedRevisionId,
        string $uploaderActorId,
        string $uploaderCompanyId,
    ): array {
        return DB::table('design_drawing_revisions')
            ->where('project_id', $projectId)
            ->where('drawing_id', $drawingId)
            ->where('discipline', $discipline)
            ->where('id', '!=', $excludedRevisionId)
            ->where('recorded_by_customer_account_id', $uploaderActorId)
            ->where('uploader_company_id', $uploaderCompanyId)
            ->where('status', 'draft')
            ->whereNotNull('file_version_id')
            ->orderBy('business_revision')
            ->orderBy('id')
            ->get([
                'id as revision_id',
                'revision_code',
                'business_revision',
                'file_version_id',
                'recorded_by_customer_account_id',
                'uploader_company_id',
            ])
            ->map(static fn (stdClass $row): array => (array) $row)
            ->all();
    }

    public function assignedReviewerCanReviewRevision(string $projectId, string $revisionId, string $reviewerAccountId): bool
    {
        $rows = DB::table('design_transmittals as transmittals')
            ->join('design_transmittal_receipts as receipts', 'receipts.transmittal_id', '=', 'transmittals.id')
            ->join('design_transmittal_review_assignments as assignments', 'assignments.transmittal_id', '=', 'transmittals.id')
            ->where('transmittals.project_id', $projectId)
            ->where('transmittals.status', 'sent')
            ->where('assignments.reviewer_customer_account_id', $reviewerAccountId)
            ->get(['transmittals.included_revision_snapshot']);

        foreach ($rows as $row) {
            $snapshot = json_decode($row->included_revision_snapshot, true, 512, JSON_THROW_ON_ERROR);
            foreach ($snapshot as $revision) {
                if (($revision['revision_id'] ?? null) === $revisionId) {
                    return true;
                }
            }
        }

        return false;
    }

    public function configuredLeadForDiscipline(string $projectId, string $discipline): ?string
    {
        $leadId = DB::table('design_project_disciplines')
            ->where('project_id', $projectId)
            ->where('discipline', $discipline)
            ->where('state', 'draft')
            ->value('lead_customer_account_id');

        return is_string($leadId) ? $leadId : null;
    }

    /** @return array{fingerprint:string,result:array<string,mixed>}|null */
    public function command(string $commandId, string $projectId, string $actorAccountId): ?array
    {
        $row = DB::table('design_comment_commands')
            ->where('command_id', $commandId)
            ->where('project_id', $projectId)
            ->where('actor_customer_account_id', $actorAccountId)
            ->first();

        return $row === null ? null : [
            'fingerprint' => $row->command_fingerprint,
            'result' => json_decode($row->result, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    public function commandExists(string $commandId): bool
    {
        return DB::table('design_comment_commands')->where('command_id', $commandId)->exists();
    }

    public function findCommentForProject(string $projectId, string $commentId): ?array
    {
        return $this->commentQuery($projectId, $commentId, false);
    }

    public function findCommentForUpdate(string $projectId, string $commentId): ?array
    {
        return $this->commentQuery($projectId, $commentId, true);
    }

    public function isLatestTransitionEvent(string $projectId, string $commentId, string $eventId): bool
    {
        $latestEventId = DB::table('design_comment_history as history')
            ->join('design_comments as comments', 'comments.id', '=', 'history.comment_id')
            ->where('comments.project_id', $projectId)
            ->where('history.comment_id', $commentId)
            ->orderByDesc('history.sequence')
            ->value('history.source_event_id');

        return is_string($latestEventId) && hash_equals($latestEventId, $eventId);
    }

    /** @return array<string,mixed>|null */
    private function commentQuery(string $projectId, string $commentId, bool $lock): ?array
    {
        $query = DB::table('design_comments as comments')
            ->join('design_drawings as drawings', 'drawings.id', '=', 'comments.drawing_id')
            ->where('comments.project_id', $projectId)
            ->where('comments.id', $commentId)
            ->select('comments.*', 'drawings.drawing_number');
        if ($lock) {
            $query->lockForUpdate();
        }
        $row = $query->first();
        if ($row === null) {
            return null;
        }

        $record = (array) $row;
        $record['responses'] = DB::table('design_comment_responses')
            ->where('comment_id', $commentId)
            ->orderBy('cycle_number')
            ->get()
            ->map(static fn (stdClass $response): array => (array) $response)
            ->all();
        $record['history'] = DB::table('design_comment_history')
            ->where('comment_id', $commentId)
            ->orderBy('sequence')
            ->get()
            ->map(static fn (stdClass $event): array => (array) $event)
            ->all();

        return $record;
    }

    /** @param list<string> $disciplines
     * @return list<array<string,mixed>>
     */
    public function listCandidatesForProject(string $projectId, array $disciplines, string $accountId, ?string $afterId, int $limit): array
    {
        $latestResponses = DB::table('design_comment_responses')
            ->select('comment_id')
            ->selectRaw('MAX(cycle_number) as cycle_number')
            ->groupBy('comment_id');
        $query = DB::table('design_comments as comments')
            ->join('design_drawings as drawings', 'drawings.id', '=', 'comments.drawing_id')
            ->whereNull('drawings.removed_at')
            ->leftJoinSub($latestResponses, 'latest_response', 'latest_response.comment_id', '=', 'comments.id')
            ->leftJoin('design_comment_responses as responses', function ($join): void {
                $join->on('responses.comment_id', '=', 'latest_response.comment_id')
                    ->on('responses.cycle_number', '=', 'latest_response.cycle_number');
            })
            ->where('comments.project_id', $projectId)
            ->where(function ($scope) use ($disciplines, $accountId): void {
                if ($disciplines !== []) {
                    $scope->whereIn('comments.discipline', $disciplines)
                        ->orWhere('comments.assigned_reviewer_customer_account_id', $accountId)
                        ->orWhere('comments.assigned_engineer_customer_account_id', $accountId);
                } else {
                    $scope->where('comments.assigned_reviewer_customer_account_id', $accountId)
                        ->orWhere('comments.assigned_engineer_customer_account_id', $accountId);
                }
            })
            ->when($afterId !== null, fn ($candidateQuery) => $candidateQuery->where('comments.id', '>', $afterId))
            ->orderBy('comments.id')
            ->limit($limit)
            ->get([
                'comments.id', 'comments.project_id', 'comments.drawing_id', 'comments.revision_id',
                'comments.discipline', 'comments.classification', 'comments.text', 'comments.anchor', 'comments.state',
                'comments.author_customer_account_id', 'comments.assigned_reviewer_customer_account_id',
                'comments.assigned_engineer_customer_account_id', 'comments.record_version',
                'comments.business_revision', 'comments.recorded_at', 'drawings.drawing_number',
                'responses.correcting_revision_id as latest_correcting_revision_id',
            ]);

        return $query->map(static fn (stdClass $row): array => (array) $row)->all();
    }

    public function appendResponse(string $commentId, string $actorAccountId, string $text, string $correctingRevisionId): array
    {
        $cycle = ((int) DB::table('design_comment_responses')->where('comment_id', $commentId)->max('cycle_number')) + 1;
        $now = now();
        $response = [
            'id' => (string) Str::uuid(),
            'comment_id' => $commentId,
            'cycle_number' => $cycle,
            'author_customer_account_id' => $actorAccountId,
            'text' => $text,
            'correcting_revision_id' => $correctingRevisionId,
            'recorded_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ];
        DB::table('design_comment_responses')->insert($response);

        return $response;
    }

    public function transitionState(string $commentId, int $expectedRecordVersion, string $state): bool
    {
        return DB::table('design_comments')
            ->where('id', $commentId)
            ->where('record_version', $expectedRecordVersion)
            ->update([
                'state' => $state,
                'record_version' => $expectedRecordVersion + 1,
                'business_revision' => DB::raw('business_revision + 1'),
                'updated_at' => now(),
            ]) === 1;
    }

    public function recordTransition(array $facts): array
    {
        $now = now();
        $record = $facts['record'];
        $eventId = isset($facts['source_event_id']) && is_string($facts['source_event_id'])
            ? $facts['source_event_id']
            : (string) Str::uuid();
        $result = [
            'recordType' => 'design.comment',
            'recordId' => $record['id'],
            'businessVersion' => (int) $record['business_revision'],
        ];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'],
            'source' => $result,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
            'occurredAt' => $now->toISOString(),
            'recordedAt' => $now->toISOString(),
            'attribution' => [
                'actorId' => $facts['actor_id'],
                'organisationId' => $facts['company_id'],
                'roleReference' => $facts['role_reference'],
            ],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => $facts['transition'],
                'result' => $result,
                'evidenceRefs' => $facts['evidence_refs'],
            ],
        ];
        $resultData = $facts['result'];
        $resultData['history'][] = [
            'transition' => $facts['history_transition'],
            'fromState' => $facts['from_state'],
            'toState' => $facts['to_state'],
            'actorCustomerAccountId' => $facts['actor_id'],
            'explanation' => $facts['explanation'],
            'occurredAt' => $now->toISOString(),
        ];
        DB::table('design_comment_history')->insert([
            'id' => (string) Str::uuid(),
            'source_event_id' => $eventId,
            'comment_id' => $record['id'],
            'sequence' => ((int) DB::table('design_comment_history')->where('comment_id', $record['id'])->max('sequence')) + 1,
            'transition' => $facts['history_transition'],
            'from_state' => $facts['from_state'],
            'to_state' => $facts['to_state'],
            'actor_customer_account_id' => $facts['actor_id'],
            'explanation' => $facts['explanation'],
            'occurred_at' => $now,
        ]);
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $facts['transition'],
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $record['id'],
            'metadata' => json_encode($facts['metadata'], JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.comment',
            'aggregate_id' => $record['id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        if ($facts['notification_action'] !== null) {
            $notificationId = (string) Str::uuid();
            $notification = $event;
            $notification['eventId'] = $notificationId;
            $notification['eventType'] = 'workflow.notification.requested';
            $notification['scope']['companyId'] = $facts['notification_company_id'];
            $notification['payload'] = [
                'kind' => 'workflow-notification',
                'requiredAction' => $facts['notification_action'],
                'sourceRecord' => $result,
                'recipientAccountId' => $facts['notification_recipient_id'],
            ];
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $notificationId,
                'event_type' => $notification['eventType'],
                'schema_version' => 2,
                'aggregate_type' => 'design.comment',
                'aggregate_id' => $record['id'],
                'scope_company_id' => $facts['notification_company_id'],
                'scope_project_id' => $facts['project_id'],
                'payload' => json_encode($notification, JSON_THROW_ON_ERROR),
                'occurred_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
        DB::table('design_comment_commands')->insert([
            'command_id' => $facts['command_id'],
            'comment_id' => $record['id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($resultData, JSON_THROW_ON_ERROR),
            'created_at' => $now,
        ]);

        return $resultData;
    }

    public function create(array $attributes): array
    {
        $record = array_merge($attributes, [
            'id' => (string) Str::uuid(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_comments')->insert($record);

        return $record;
    }

    public function recordRaised(array $facts): void
    {
        $record = $facts['record'];
        $now = now();
        $eventId = (string) $facts['source_event_id'];
        $result = [
            'recordType' => 'design.comment',
            'recordId' => $record['id'],
            'businessVersion' => (int) $record['business_revision'],
        ];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'],
            'source' => $result,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['consultant_company_id']],
            'occurredAt' => $now->toISOString(),
            'recordedAt' => $now->toISOString(),
            'attribution' => [
                'actorId' => $facts['actor_id'],
                'organisationId' => $facts['company_id'],
                'roleReference' => 'owner-technical-reviewer',
            ],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => 'design.comment.raise',
                'result' => $result,
                'evidenceRefs' => [],
            ],
        ];

        DB::table('design_comment_history')->insert([
            'id' => (string) Str::uuid(),
            'source_event_id' => $eventId,
            'comment_id' => $record['id'],
            'sequence' => 1,
            'transition' => 'raised',
            'from_state' => null,
            'to_state' => 'open',
            'actor_customer_account_id' => $facts['actor_id'],
            'explanation' => null,
            'occurred_at' => $now,
        ]);
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'design.comment.raise',
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $record['id'],
            'metadata' => json_encode([
                'drawing_id' => $record['drawing_id'],
                'revision_id' => $record['revision_id'],
                'classification' => $record['classification'],
                'assigned_engineer_customer_account_id' => $record['assigned_engineer_customer_account_id'],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.comment',
            'aggregate_id' => $record['id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $notification = $event;
        $notification['eventId'] = (string) Str::uuid();
        $notification['eventType'] = 'workflow.notification.requested';
        $notification['scope']['companyId'] = $facts['consultant_company_id'];
        $notification['payload'] = [
            'kind' => 'workflow-notification',
            'requiredAction' => 'design.respond-comment',
            'sourceRecord' => $result,
            'recipientAccountId' => $record['assigned_engineer_customer_account_id'],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $notification['eventId'],
            'event_type' => $notification['eventType'],
            'schema_version' => 2,
            'aggregate_type' => 'design.comment',
            'aggregate_id' => $record['id'],
            'scope_company_id' => $facts['consultant_company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($notification, JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        DB::table('design_comment_commands')->insert([
            'command_id' => $facts['command_id'],
            'comment_id' => $record['id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($facts['result'], JSON_THROW_ON_ERROR),
            'created_at' => $now,
        ]);
    }
}
