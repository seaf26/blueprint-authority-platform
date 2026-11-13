<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentDesignConceptApprovalRepository implements DesignConceptApprovalRepository
{
    public function lockProject(string $projectId): void
    {
        DB::table('design_project_concept_gate_locks')->insertOrIgnore([
            'project_id' => $projectId,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_project_concept_gate_locks')->where('project_id', $projectId)->lockForUpdate()->first();
    }

    public function findSubmission(string $projectId, string $submissionId): ?array
    {
        $row = DB::table('design_concept_submissions')
            ->where('project_id', $projectId)
            ->where('id', $submissionId)
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function findSubmissionByCommand(string $commandId): ?array
    {
        $row = DB::table('design_concept_submissions')->where('command_id', $commandId)->first();

        return $row === null ? null : (array) $row;
    }

    public function latestSubmissionForProjectForUpdate(string $projectId): ?array
    {
        $row = DB::table('design_concept_submissions')
            ->where('project_id', $projectId)
            ->orderByDesc('sequence')
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function findDecisionForSubmission(string $submissionId): ?array
    {
        $row = DB::table('design_concept_decisions')->where('submission_id', $submissionId)->first();

        return $row === null ? null : (array) $row;
    }

    public function findDecisionByCommand(string $commandId): ?array
    {
        $row = DB::table('design_concept_decisions')->where('command_id', $commandId)->first();

        return $row === null ? null : (array) $row;
    }

    public function history(string $projectId, int $limit = 100): array
    {
        $items = DB::table('design_concept_submissions as s')
            ->leftJoin('design_concept_decisions as d', 'd.submission_id', '=', 's.id')
            ->where('s.project_id', $projectId)
            ->orderByDesc('s.sequence')
            ->limit(max(1, min($limit, 100)))
            ->get([
                's.id', 's.sequence', 's.file_version_id', 's.business_version', 's.filename', 's.media_type',
                's.submitted_by_customer_account_id', 's.submitted_at', 'd.id as decision_id', 'd.decision',
                'd.file_version_id as decision_file_version_id', 'd.business_version as decision_business_version',
                'd.decided_by_customer_account_id', 'd.decided_at',
            ])
            ->map(static fn (object $row): array => [
                'id' => $row->id,
                'sequence' => (int) $row->sequence,
                'file_version_id' => $row->file_version_id,
                'business_version' => (int) $row->business_version,
                'filename' => $row->filename,
                'media_type' => $row->media_type,
                'submitted_by_customer_account_id' => $row->submitted_by_customer_account_id,
                'submitted_at' => $row->submitted_at,
                'state' => $row->decision ?? 'pending-review',
                'decision' => $row->decision_id === null ? null : [
                    'id' => $row->decision_id,
                    'file_version_id' => $row->decision_file_version_id,
                    'business_version' => (int) $row->decision_business_version,
                    'decision' => $row->decision,
                    'decided_by_customer_account_id' => $row->decided_by_customer_account_id,
                    'decided_at' => $row->decided_at,
                ],
            ])
            ->all();

        if ($items === []) {
            return [];
        }

        $rankedLinkedDrawings = DB::table('design_drawing_submission_concept_links as l')
            ->join('design_drawing_submissions as ds', 'ds.id', '=', 'l.drawing_submission_id')
            ->where('l.project_id', $projectId)
            ->whereIn('l.concept_submission_id', array_column($items, 'id'))
            ->select([
                'l.concept_submission_id',
                'ds.id as drawing_submission_id', 'ds.drawing_id', 'ds.revision_id', 'ds.file_version_id as drawing_file_version_id',
                'ds.business_version as drawing_business_version', 'ds.submitted_at as drawing_submitted_at',
            ])
            ->selectRaw('COUNT(*) OVER (PARTITION BY l.concept_submission_id) as linked_drawing_count')
            ->selectRaw('ROW_NUMBER() OVER (PARTITION BY l.concept_submission_id ORDER BY ds.submitted_at DESC, ds.id DESC) as link_rank');
        $linkedDrawings = DB::query()
            ->fromSub($rankedLinkedDrawings, 'ranked_links')
            ->where('link_rank', '<=', 100)
            ->orderBy('concept_submission_id')
            ->orderByDesc('drawing_submitted_at')
            ->orderByDesc('drawing_submission_id')
            ->get();
        $linksByConcept = [];
        $linkedDrawingCounts = [];
        foreach ($linkedDrawings as $link) {
            $linkedDrawingCounts[$link->concept_submission_id] = (int) $link->linked_drawing_count;
            $linksByConcept[$link->concept_submission_id][] = [
                'drawing_submission_id' => $link->drawing_submission_id,
                'drawing_id' => $link->drawing_id,
                'revision_id' => $link->revision_id,
                'file_version_id' => $link->drawing_file_version_id,
                'business_version' => (int) $link->drawing_business_version,
                'submitted_at' => $link->drawing_submitted_at,
            ];
        }

        return array_map(static function (array $item) use ($linksByConcept, $linkedDrawingCounts): array {
            $linkedDrawingsForConcept = $linksByConcept[$item['id']] ?? [];
            $linkedDrawingCount = $linkedDrawingCounts[$item['id']] ?? 0;
            $item['linked_drawings'] = $linkedDrawingsForConcept;
            $item['linked_drawing_count'] = $linkedDrawingCount;
            $item['linked_drawings_truncated'] = $linkedDrawingCount > count($linkedDrawingsForConcept);

            return $item;
        }, $items);
    }

    /**
     * @param  array<string, mixed>  $submission
     * @return array<string, mixed>
     */
    public function createSubmission(array $submission): array
    {
        $record = array_merge($submission, ['id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('design_concept_submissions')->insert($record);

        return $record;
    }

    /**
     * @param  array<string, mixed>  $decision
     * @return array<string, mixed>
     */
    public function createDecision(array $decision): array
    {
        $record = array_merge($decision, ['id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('design_concept_decisions')->insert($record);

        return $record;
    }

    public function latestApprovedForProjectForUpdate(string $projectId): ?array
    {
        $submission = $this->latestSubmissionForProjectForUpdate($projectId);
        if ($submission === null) {
            return null;
        }
        $decision = DB::table('design_concept_decisions')
            ->where('project_id', $projectId)
            ->where('submission_id', $submission['id'])
            ->where('decision', 'approved')
            ->lockForUpdate()
            ->first();
        if ($decision === null || $decision->file_version_id !== $submission['file_version_id']
            || (int) $decision->business_version !== (int) $submission['business_version']) {
            return null;
        }

        return ['submission' => $submission, 'decision' => (array) $decision];
    }

    public function linkIssue(array $link): void
    {
        DB::table('design_transmittal_concept_links')->insert(array_merge($link, ['linked_at' => now()]));
    }

    public function linkDrawingSubmission(array $link): void
    {
        DB::table('design_drawing_submission_concept_links')->insert(array_merge($link, ['linked_at' => now()]));
    }

    public function recordDeliveryAudit(array $audit): void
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

    /** @param array<string,mixed> $facts */
    public function recordChange(array $facts): string
    {
        $occurredAt = now();
        $eventId = (string) Str::uuid();
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'],
            'source' => [
                'recordType' => 'design.concept',
                'recordId' => $facts['record_id'],
                'businessVersion' => (int) $facts['business_version'],
            ],
            'scope' => ['projectId' => $facts['project_id']],
            'occurredAt' => $occurredAt->toISOString(),
            'recordedAt' => $occurredAt->toISOString(),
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
                'result' => [
                    'recordType' => 'design.concept',
                    'recordId' => $facts['record_id'],
                    'businessVersion' => (int) $facts['business_version'],
                    'state' => $facts['state'],
                ],
                'evidenceRefs' => [$facts['evidence_ref']],
            ],
        ];

        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $facts['transition'],
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $facts['record_id'],
            'metadata' => json_encode([
                'businessVersion' => (int) $facts['business_version'],
                'state' => $facts['state'],
                'fileVersionId' => $facts['file_version_id'],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.concept',
            'aggregate_id' => $facts['record_id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);

        return $eventId;
    }
}
