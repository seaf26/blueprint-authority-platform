<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Models\DesignTransmittal;
use App\Modules\Design\Repositories\Contracts\DesignTransmittalRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentDesignTransmittalRepository implements DesignTransmittalRepository
{
    public function findCommand(string $commandId): ?array
    {
        $draft = DesignTransmittal::query()->where('create_command_id', $commandId)->first();
        if ($draft !== null) {
            return [
                'transmittal_id' => $draft->id,
                'fingerprint' => $draft->create_command_fingerprint,
                'result' => $draft->create_command_result ?? $this->draftResult($draft),
            ];
        }

        $command = DB::table('design_transmittal_commands')->where('command_id', $commandId)->first();

        return $command === null ? null : [
            'transmittal_id' => $command->transmittal_id,
            'fingerprint' => $command->command_fingerprint,
            'result' => json_decode($command->result, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    public function create(array $attributes): DesignTransmittal
    {
        $transmittal = DesignTransmittal::query()->create(array_merge($attributes, [
            'id' => (string) Str::uuid(),
            'created_at' => now(),
            'updated_at' => now(),
        ]));
        $transmittal->forceFill(['create_command_result' => $this->draftResult($transmittal)])->save();

        return $transmittal;
    }

    public function findForProject(string $projectId, string $transmittalId): ?DesignTransmittal
    {
        return DesignTransmittal::query()->whereKey($transmittalId)->where('project_id', $projectId)->first();
    }

    public function findAssignedReceivedForReviewer(string $projectId, string $transmittalId, string $reviewerAccountId): ?DesignTransmittal
    {
        return DesignTransmittal::query()
            ->whereKey($transmittalId)
            ->where('project_id', $projectId)
            ->where('status', 'sent')
            ->whereExists(static function ($query) use ($reviewerAccountId): void {
                $query->selectRaw('1')
                    ->from('design_transmittal_receipts as receipts')
                    ->join('design_transmittal_review_assignments as assignments', 'assignments.transmittal_id', '=', 'receipts.transmittal_id')
                    ->whereColumn('receipts.transmittal_id', 'design_transmittals.id')
                    ->whereColumn('receipts.owner_company_id', 'design_transmittals.recipient_company_id')
                    ->whereColumn('receipts.source_business_version', 'design_transmittals.business_revision')
                    ->where('receipts.status', 'under-review')
                    ->where('assignments.reviewer_customer_account_id', $reviewerAccountId);
            })
            ->first();
    }

    public function findForProjectForUpdate(string $projectId, string $transmittalId): ?DesignTransmittal
    {
        return DesignTransmittal::query()->whereKey($transmittalId)->where('project_id', $projectId)->lockForUpdate()->first();
    }

    public function attachCoverLetter(DesignTransmittal $transmittal, string $fileVersionId, array $evidenceRef): bool
    {
        if ($transmittal->status !== 'draft') {
            return false;
        }
        if ($transmittal->cover_letter_file_version_id !== null) {
            return $transmittal->cover_letter_file_version_id === $fileVersionId;
        }

        $transmittal->forceFill([
            'cover_letter_file_version_id' => $fileVersionId,
            'cover_letter_evidence_ref' => $evidenceRef,
            'record_version' => ((int) $transmittal->record_version) + 1,
        ])->save();

        return true;
    }

    public function allocateIssueNumber(string $projectId): string
    {
        DB::table('design_transmittal_number_sequences')->insertOrIgnore([
            'project_id' => $projectId,
            'next_ordinal' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $sequence = DB::table('design_transmittal_number_sequences')->where('project_id', $projectId)->lockForUpdate()->first();
        if ($sequence === null) {
            throw new \RuntimeException('The transmittal number sequence is unavailable.');
        }

        $ordinal = (int) $sequence->next_ordinal;
        DB::table('design_transmittal_number_sequences')->where('project_id', $projectId)->update([
            'next_ordinal' => $ordinal + 1,
            'updated_at' => now(),
        ]);

        return 'BA-TR-'.str_pad((string) $ordinal, 4, '0', STR_PAD_LEFT);
    }

    public function issue(DesignTransmittal $transmittal, string $issueNumber, string $actorId, string $commandId, string $fingerprint): void
    {
        $transmittal->forceFill([
            'status' => 'sent',
            'issue_number' => $issueNumber,
            'issued_by_customer_account_id' => $actorId,
            'sent_at' => now(),
            'issue_command_id' => $commandId,
            'issue_command_fingerprint' => $fingerprint,
            'record_version' => ((int) $transmittal->record_version) + 1,
            'business_revision' => ((int) $transmittal->business_revision) + 1,
        ])->save();
    }

    /**
     * @param  array{id:string,transmittal_id:string,owner_company_id:string,received_by_customer_account_id:string,source_business_version:int,received_at:\DateTimeInterface|string,status:string,record_version:int}  $receipt
     * @param  list<string>  $reviewerAccountIds
     */
    public function createReceiptAndAssignments(array $receipt, array $reviewerAccountIds, string $assignedByAccountId): void
    {
        DB::table('design_transmittal_receipts')->insert(array_merge($receipt, [
            'created_at' => now(),
            'updated_at' => now(),
        ]));

        foreach ($reviewerAccountIds as $reviewerAccountId) {
            DB::table('design_transmittal_review_assignments')->insert([
                'id' => (string) Str::uuid(),
                'transmittal_id' => $receipt['transmittal_id'],
                'reviewer_customer_account_id' => $reviewerAccountId,
                'assigned_by_customer_account_id' => $assignedByAccountId,
                'assigned_at' => $receipt['received_at'],
                'created_at' => $receipt['received_at'],
                'updated_at' => $receipt['received_at'],
            ]);
        }
    }

    public function hasReceipt(string $transmittalId): bool
    {
        return DB::table('design_transmittal_receipts')->where('transmittal_id', $transmittalId)->exists();
    }

    public function reviewSlaDurationSecondsForProjectForUpdate(string $projectId): ?int
    {
        $duration = DB::table('design_project_transmittal_review_slas')
            ->where('project_id', $projectId)
            ->lockForUpdate()
            ->value('review_duration_seconds');

        return $duration === null || (int) $duration < 1 ? null : (int) $duration;
    }

    public function lockProjectForUpdate(string $projectId): bool
    {
        return DB::table('projects')->where('id', $projectId)->lockForUpdate()->first(['id']) !== null;
    }

    public function receiptInbox(string $projectId): array
    {
        return DB::table('design_transmittals as transmittals')
            ->leftJoin('design_transmittal_receipts as receipts', 'receipts.transmittal_id', '=', 'transmittals.id')
            ->where('transmittals.project_id', $projectId)
            ->where('transmittals.status', 'sent')
            ->whereNull('receipts.id')
            ->orderBy('transmittals.sent_at')
            ->get([
                'transmittals.id as transmittal_id',
                'transmittals.project_id',
                'transmittals.issue_number',
                'transmittals.sent_at',
                'transmittals.business_revision',
                'transmittals.record_version',
                'transmittals.cover_letter_file_version_id',
                'transmittals.included_revision_snapshot',
            ])
            ->map(static function (object $row): array {
                $snapshot = json_decode($row->included_revision_snapshot, true, 512, JSON_THROW_ON_ERROR);
                $revisions = array_map(static fn (array $revision): array => [
                    'revisionId' => $revision['revision_id'],
                    'drawingId' => $revision['drawing_id'],
                    'discipline' => $revision['discipline'],
                    'revisionCode' => $revision['revision_code'],
                    'businessVersion' => (int) $revision['business_version'],
                    'fileVersionId' => $revision['file_version_id'],
                ], $snapshot);

                return [
                    'transmittalId' => $row->transmittal_id,
                    'projectId' => $row->project_id,
                    'issueNumber' => $row->issue_number,
                    'sentAt' => $row->sent_at,
                    'sourceBusinessVersion' => (int) $row->business_revision,
                    'expectedConcurrencyVersion' => (int) $row->record_version,
                    'coverLetterFileVersionId' => $row->cover_letter_file_version_id,
                    'includedRevisions' => $revisions,
                ];
            })
            ->all();
    }

    /**
     * @param  list<string>|null  $candidateTransmittalIds
     * @return list<array<string,mixed>>
     */
    public function reviewQueue(string $projectId, string $reviewerAccountId, ?array $candidateTransmittalIds = null): array
    {
        if ($candidateTransmittalIds === []) {
            return [];
        }

        $query = DB::table('design_transmittal_review_assignments as assignments')
            ->join('design_transmittal_receipts as receipts', 'receipts.transmittal_id', '=', 'assignments.transmittal_id')
            ->join('design_transmittals as transmittals', 'transmittals.id', '=', 'assignments.transmittal_id')
            ->where('transmittals.project_id', $projectId)
            ->where('assignments.reviewer_customer_account_id', $reviewerAccountId);

        if ($candidateTransmittalIds !== null) {
            $query->whereIn('transmittals.id', $candidateTransmittalIds);
        }

        return $query->orderBy('receipts.received_at')
            ->get([
                'transmittals.id as transmittal_id',
                'transmittals.project_id',
                'transmittals.issue_number',
                'transmittals.sent_at',
                'transmittals.cover_letter_file_version_id',
                'transmittals.included_revision_snapshot',
                'receipts.id as receipt_id',
                'receipts.status',
                'receipts.received_at',
                'receipts.review_sla_duration_seconds',
                'receipts.review_due_at',
                'receipts.source_business_version',
            ])
            ->map(static function (object $row): array {
                $snapshot = json_decode($row->included_revision_snapshot, true, 512, JSON_THROW_ON_ERROR);
                $revisions = array_map(static fn (array $revision): array => [
                    'revisionId' => $revision['revision_id'],
                    'drawingId' => $revision['drawing_id'],
                    'discipline' => $revision['discipline'],
                    'revisionCode' => $revision['revision_code'],
                    'businessVersion' => (int) $revision['business_version'],
                    'fileVersionId' => $revision['file_version_id'],
                ], $snapshot);

                return [
                    'transmittalId' => $row->transmittal_id,
                    'projectId' => $row->project_id,
                    'issueNumber' => $row->issue_number,
                    'status' => $row->status,
                    'sentAt' => $row->sent_at,
                    'receivedAt' => $row->received_at,
                    'reviewSlaDurationSeconds' => $row->review_sla_duration_seconds === null ? null : (int) $row->review_sla_duration_seconds,
                    'reviewDueAt' => $row->review_due_at,
                    'sourceBusinessVersion' => (int) $row->source_business_version,
                    'coverLetterFileVersionId' => $row->cover_letter_file_version_id,
                    'includedRevisions' => $revisions,
                ];
            })
            ->all();
    }

    public function saveCommand(string $commandId, string $transmittalId, string $fingerprint, array $result): void
    {
        DB::table('design_transmittal_commands')->insert([
            'command_id' => $commandId,
            'transmittal_id' => $transmittalId,
            'command_fingerprint' => $fingerprint,
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
    }

    /**
     * @param array{
     *   transition:string,
     *   transmittal:DesignTransmittal,
     *   actor_id:string,
     *   company_id:string,
     *   command_id:string,
     *   evidence_refs:list<array<string,mixed>>,
     *   metadata:array<string,mixed>,
     *   role_reference?:string,
     *   scope_company_id?:string,
     *   source_business_version?:int
     * } $facts
     * @return array{event_id:string,notification_event_id?:string}
     */
    public function recordChange(array $facts): array
    {
        $at = now();
        $eventId = (string) Str::uuid();
        $record = $facts['transmittal'];
        $transition = $facts['transition'];
        $sourceBusinessVersion = $facts['source_business_version'] ?? ($transition === 'design.transmittal.issue'
            ? max(1, (int) $record->business_revision - 1)
            : (int) $record->business_revision);
        $recordScopeCompanyId = $facts['scope_company_id'] ?? $facts['company_id'];
        $result = [
            'recordType' => 'design.transmittal',
            'recordId' => $record->id,
            'businessVersion' => $sourceBusinessVersion,
        ];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'],
            'source' => $result,
            'scope' => ['projectId' => $record->project_id, 'companyId' => $recordScopeCompanyId],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => [
                'actorId' => $facts['actor_id'],
                'organisationId' => $facts['company_id'],
                'roleReference' => $facts['role_reference'] ?? 'consultant-document-controller',
            ],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => $transition,
                'result' => $result,
                'evidenceRefs' => $facts['evidence_refs'],
            ],
        ];

        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $transition,
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $record->project_id,
            'record_id' => $record->id,
            'metadata' => json_encode($facts['metadata'], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.transmittal',
            'aggregate_id' => $record->id,
            'scope_company_id' => $recordScopeCompanyId,
            'scope_project_id' => $record->project_id,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        $notificationId = null;
        if ($transition === 'design.transmittal.issue') {
            $sourceDraft = [
                'recordType' => 'design.transmittal',
                'recordId' => $record->id,
                'businessVersion' => $sourceBusinessVersion,
            ];
            $notificationId = (string) Str::uuid();
            $notification = [
                'eventId' => $notificationId,
                'eventType' => 'workflow.notification.requested',
                'schemaVersion' => 2,
                'producer' => ['name' => 'design', 'version' => '1.0.0'],
                'source' => $sourceDraft,
                'scope' => ['projectId' => $record->project_id, 'companyId' => $facts['company_id']],
                'occurredAt' => $at->toISOString(),
                'recordedAt' => $at->toISOString(),
                'attribution' => [
                    'actorId' => $facts['actor_id'],
                    'organisationId' => $facts['company_id'],
                    'roleReference' => 'consultant-document-controller',
                ],
                'correlationId' => (string) Str::uuid(),
                'causationId' => $facts['command_id'],
                'payload' => [
                    'kind' => 'workflow-notification',
                    'requiredAction' => 'design.review-transmittal',
                    'sourceRecord' => $sourceDraft,
                ],
            ];
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $notificationId,
                'event_type' => $notification['eventType'],
                'schema_version' => $notification['schemaVersion'],
                'aggregate_type' => 'design.transmittal',
                'aggregate_id' => $record->id,
                'scope_company_id' => $facts['company_id'],
                'scope_project_id' => $record->project_id,
                'payload' => json_encode($notification, JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
        }

        return $notificationId === null
            ? ['event_id' => $eventId]
            : ['event_id' => $eventId, 'notification_event_id' => $notificationId];
    }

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

    /** @return array<string, mixed> */
    private function draftResult(DesignTransmittal $transmittal): array
    {
        return [
            'id' => $transmittal->id,
            'project_id' => $transmittal->project_id,
            'status' => $transmittal->status,
            'recipient_company_id' => $transmittal->recipient_company_id,
            'included_revision_ids' => array_column($transmittal->included_revision_snapshot, 'revision_id'),
            'cover_letter_file_version_id' => $transmittal->cover_letter_file_version_id,
            'record_version' => (int) $transmittal->record_version,
        ];
    }
}
