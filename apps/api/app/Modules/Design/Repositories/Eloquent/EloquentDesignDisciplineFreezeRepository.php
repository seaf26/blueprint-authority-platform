<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignDisciplineFreezeRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentDesignDisciplineFreezeRepository implements DesignDisciplineFreezeRepository
{
    /** @return array<string,mixed>|null */
    public function packageForUpdate(string $projectId, string $discipline): ?array
    {
        $row = DB::table('design_project_disciplines')
            ->where('project_id', $projectId)
            ->where('discipline', $discipline)
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function isFrozenForUpdate(string $projectId, string $discipline): bool
    {
        return DB::table('design_project_disciplines')
            ->where('project_id', $projectId)
            ->where('discipline', $discipline)
            ->lockForUpdate()
            ->value('state') === 'frozen';
    }

    public function command(string $commandId): ?array
    {
        $row = DB::table('design_package_commands')->where('command_id', $commandId)->first();
        if ($row === null) {
            return null;
        }

        return [
            'fingerprint' => $row->command_fingerprint,
            'actor_id' => $row->actor_customer_account_id,
            'result' => json_decode($row->result, true, 512, JSON_THROW_ON_ERROR),
        ];
    }

    public function freezeForPackageVersion(string $projectId, string $packageId, int $freezeBusinessVersion, bool $forUpdate = false): ?array
    {
        $query = DB::table('design_discipline_freezes')
            ->where('project_id', $projectId)
            ->where('package_id', $packageId)
            ->where('freeze_business_version', $freezeBusinessVersion);
        if ($forUpdate) {
            $query->lockForUpdate();
        }
        $freeze = $query->first(['id', 'freeze_business_version', 'frozen_by_customer_account_id']);

        return $freeze === null ? null : (array) $freeze;
    }

    public function freezeConditions(string $projectId, string $discipline): array
    {
        $blockers = [];
        $snapshot = [];
        $drawings = DB::table('design_drawings')
            ->where('project_id', $projectId)
            ->whereNull('removed_at')
            ->where('discipline', $discipline)
            ->orderBy('drawing_number_normalized')
            ->orderBy('id')
            ->get(['id', 'drawing_number']);

        foreach ($drawings as $drawing) {
            $revision = DB::table('design_drawing_revisions')
                ->where('project_id', $projectId)
                ->where('drawing_id', $drawing->id)
                ->orderByDesc('business_revision')
                ->orderByDesc('id')
                ->first(['id', 'business_revision', 'status', 'file_version_id']);

            if ($revision === null || $revision->status !== 'approved' || $revision->file_version_id === null) {
                $blockers[] = [
                    'type' => 'drawing-not-approved',
                    'drawingId' => $drawing->id,
                    'drawingNumber' => $drawing->drawing_number,
                    'currentRevisionId' => $revision === null ? null : $revision->id,
                    'currentRevisionStatus' => $revision === null ? 'missing' : $revision->status,
                ];
            } else {
                $snapshot[] = [
                    'drawingId' => $drawing->id,
                    'revisionId' => $revision->id,
                    'businessVersion' => (int) $revision->business_revision,
                    'fileVersionId' => $revision->file_version_id,
                ];
            }

            $comments = DB::table('design_comments')
                ->where('drawing_id', $drawing->id)
                ->where('classification', 'major')
                ->where('state', '!=', 'closed')
                ->orderBy('id')
                ->get(['id', 'state']);
            foreach ($comments as $comment) {
                $blockers[] = [
                    'type' => 'major-comment-not-closed',
                    'drawingId' => $drawing->id,
                    'drawingNumber' => $drawing->drawing_number,
                    'commentId' => $comment->id,
                    'commentState' => $comment->state,
                ];
            }
        }

        return ['blockers' => $blockers, 'snapshot' => $snapshot];
    }

    public function readiness(string $projectId): array
    {
        return $this->readinessFor($projectId, false);
    }

    public function readinessForTenderPublication(string $projectId): array
    {
        return $this->readinessFor($projectId, true);
    }

    /** @return array{ready:bool,missing:list<string>,blockers:list<array{discipline:string,reasons:list<array<string,mixed>>}>,freezeRefs:list<array<string,mixed>>,packages:list<array<string,mixed>>} */
    private function readinessFor(string $projectId, bool $forUpdate): array
    {
        $required = ['architectural', 'structural', 'mep', 'low-current', 'civil'];
        $packageQuery = DB::table('design_project_disciplines')->where('project_id', $projectId);
        if ($forUpdate) {
            $packageQuery->lockForUpdate();
        }
        $packages = $packageQuery->get()->keyBy('discipline');
        $missing = [];
        $blockers = [];
        $freezeRefs = [];
        $packageStates = [];
        foreach ($required as $discipline) {
            $package = $packages->get($discipline);
            $packageStates[] = [
                'discipline' => $discipline,
                'recordId' => $package?->id,
                'state' => $package?->state,
                'businessVersion' => $package === null ? null : (int) $package->business_revision,
                'concurrencyVersion' => $package === null ? null : (int) $package->record_version,
            ];
            if ($package === null) {
                $missing[] = $discipline;
                $blockers[] = [
                    'discipline' => $discipline,
                    'reasons' => [['type' => 'package-missing']],
                ];

                continue;
            }
            if ($package->state !== 'frozen') {
                $missing[] = $discipline;
                $blockers[] = [
                    'discipline' => $discipline,
                    'reasons' => [['type' => 'package-not-frozen']],
                ];

                continue;
            }
            $freezeQuery = DB::table('design_discipline_freezes')
                ->where('project_id', $projectId)
                ->where('package_id', $package->id)
                ->where('freeze_business_version', $package->business_revision);
            if ($forUpdate) {
                $freezeQuery->lockForUpdate();
            }
            $freeze = $freezeQuery->first(['included_revision_snapshot']);
            if ($freeze === null) {
                $missing[] = $discipline;
                $blockers[] = [
                    'discipline' => $discipline,
                    'reasons' => [['type' => 'freeze-record-missing']],
                ];

                continue;
            }
            $includedRevisions = json_decode($freeze->included_revision_snapshot, true, 512, JSON_THROW_ON_ERROR);
            $current = $this->freezeConditions($projectId, $discipline);
            $reasons = [];
            if ($current['blockers'] !== []) {
                $reasons[] = [
                    'type' => 'freeze-conditions-blocked',
                    'blockers' => $current['blockers'],
                ];
            }
            if ($this->canonicalizeJsonValue($current['snapshot']) !== $this->canonicalizeJsonValue($includedRevisions)) {
                $reasons[] = [
                    'type' => 'freeze-snapshot-stale',
                    'frozenSnapshot' => $includedRevisions,
                    'currentSnapshot' => $current['snapshot'],
                ];
            }
            if ($reasons !== []) {
                $missing[] = $discipline;
                $blockers[] = ['discipline' => $discipline, 'reasons' => $reasons];

                continue;
            }
            $freezeRefs[] = [
                'discipline' => $discipline,
                'package' => [
                    'recordType' => 'design.discipline-package',
                    'recordId' => $package->id,
                    'businessVersion' => (int) $package->business_revision,
                ],
                'includedRevisions' => $includedRevisions,
            ];
        }

        return [
            'ready' => $missing === [] && count($freezeRefs) === count($required),
            'missing' => $missing,
            'blockers' => $blockers,
            'freezeRefs' => $freezeRefs,
            'packages' => $packageStates,
        ];
    }

    private function canonicalizeJsonValue(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        if (array_is_list($value)) {
            return array_map($this->canonicalizeJsonValue(...), $value);
        }

        ksort($value);

        foreach ($value as $key => $item) {
            $value[$key] = $this->canonicalizeJsonValue($item);
        }

        return $value;
    }

    public function commitFreeze(array $facts): array
    {
        $at = now();
        $package = $facts['package'];
        $newBusinessVersion = (int) $package['business_revision'] + 1;
        $newRecordVersion = (int) $package['record_version'] + 1;
        $eventId = (string) Str::uuid();
        $source = [
            'recordType' => 'design.discipline-package',
            'recordId' => $package['id'],
            'businessVersion' => $newBusinessVersion,
        ];
        $result = [
            'outcome' => 'committed',
            'result' => ['resultId' => (string) Str::uuid(), 'eventId' => $eventId],
            'record' => $source,
            'versions' => ['businessVersion' => $newBusinessVersion, 'concurrencyVersion' => $newRecordVersion],
        ];

        DB::table('design_project_disciplines')
            ->where('id', $package['id'])
            ->where('record_version', $package['record_version'])
            ->update([
                'state' => 'frozen',
                'record_version' => $newRecordVersion,
                'business_revision' => $newBusinessVersion,
                'command_id' => $facts['command_id'],
                'command_fingerprint' => $facts['fingerprint'],
                'updated_at' => $at,
            ]);
        DB::table('design_discipline_freezes')->insert([
            'id' => (string) Str::uuid(),
            'project_id' => $facts['project_id'],
            'package_id' => $package['id'],
            'discipline' => $facts['discipline'],
            'freeze_business_version' => $newBusinessVersion,
            'included_revision_snapshot' => json_encode($facts['snapshot'], JSON_THROW_ON_ERROR),
            'frozen_by_customer_account_id' => $facts['actor_id'],
            'role_reference' => $facts['role_reference'],
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'frozen_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        DB::table('design_package_commands')->insert([
            'command_id' => $facts['command_id'],
            'package_id' => $package['id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_type' => 'design.discipline.freeze',
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);

        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '1.0.0'],
            'source' => $source,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => $facts['role_reference']],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'design.discipline.freeze', 'result' => $source, 'evidenceRefs' => []],
        ];
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'design.discipline.freeze',
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $package['id'],
            'metadata' => json_encode([
                'discipline' => $facts['discipline'],
                'freeze_business_version' => $newBusinessVersion,
                'included_revision_snapshot' => $facts['snapshot'],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.discipline-package',
            'aggregate_id' => $package['id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        return $result;
    }

    public function commitUnfreeze(array $facts): array
    {
        $at = now();
        $package = $facts['package'];
        $priorFreeze = $facts['prior_freeze'];
        $newBusinessVersion = (int) $package['business_revision'] + 1;
        $newRecordVersion = (int) $package['record_version'] + 1;
        $eventId = (string) Str::uuid();
        $source = [
            'recordType' => 'design.discipline-package',
            'recordId' => $package['id'],
            'businessVersion' => $newBusinessVersion,
        ];
        $result = [
            'outcome' => 'committed',
            'result' => ['resultId' => (string) Str::uuid(), 'eventId' => $eventId],
            'record' => $source,
            'versions' => ['businessVersion' => $newBusinessVersion, 'concurrencyVersion' => $newRecordVersion],
        ];

        DB::table('design_project_disciplines')
            ->where('id', $package['id'])
            ->where('record_version', $package['record_version'])
            ->update([
                'state' => 'draft',
                'record_version' => $newRecordVersion,
                'business_revision' => $newBusinessVersion,
                'command_id' => $facts['command_id'],
                'command_fingerprint' => $facts['fingerprint'],
                'updated_at' => $at,
            ]);
        DB::table('design_discipline_unfreezes')->insert([
            'id' => (string) Str::uuid(),
            'project_id' => $facts['project_id'],
            'package_id' => $package['id'],
            'prior_freeze_id' => $priorFreeze['id'],
            'discipline' => $facts['discipline'],
            'prior_freeze_business_version' => $priorFreeze['freeze_business_version'],
            'unfrozen_by_customer_account_id' => $facts['actor_id'],
            'role_reference' => $facts['role_reference'],
            'reason' => $facts['reason'],
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'unfrozen_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        DB::table('design_package_commands')->insert([
            'command_id' => $facts['command_id'],
            'package_id' => $package['id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_type' => 'design.discipline.unfreeze',
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);

        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '1.0.0'],
            'source' => $source,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => $facts['role_reference']],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => 'design.discipline.unfreeze',
                'result' => $source,
                'evidenceRefs' => [],
                'priorFreezeId' => $priorFreeze['id'],
                'reason' => $facts['reason'],
            ],
        ];
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'design.discipline.unfreeze',
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'record_id' => $package['id'],
            'metadata' => json_encode([
                'discipline' => $facts['discipline'],
                'prior_freeze_id' => $priorFreeze['id'],
                'prior_freeze_business_version' => $priorFreeze['freeze_business_version'],
                'reason' => $facts['reason'],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'design.discipline-package',
            'aggregate_id' => $package['id'],
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        return $result;
    }
}
