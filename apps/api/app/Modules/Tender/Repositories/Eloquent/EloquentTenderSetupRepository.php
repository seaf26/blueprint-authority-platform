<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderSetupRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderSetupRepository implements TenderSetupRepository
{
    public function commandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_setup_commands')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function workFieldForUpdate(string $workFieldId): ?array
    {
        $row = DB::table('tender_work_fields')->where('id', $workFieldId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function projectForUpdate(string $projectId): ?array
    {
        $row = DB::table('projects')->where('id', $projectId)->lockForUpdate()->first(['id', 'status']);

        return $row === null ? null : (array) $row;
    }

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>
     */
    public function createWorkField(array $facts): array
    {
        $id = (string) Str::uuid();
        $at = now();
        DB::table('tender_work_fields')->insert(['id' => $id, 'code' => $facts['code'], 'label' => $facts['label'], 'active' => true, 'created_at' => $at, 'updated_at' => $at]);
        $record = ['id' => $id, 'code' => $facts['code'], 'label' => $facts['label'], 'active' => true];
        $this->record($facts, 'tender.work-field.created', $record, null, $id, null, null, $at);

        return $record;
    }

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>|null
     */
    public function updateWorkField(string $workFieldId, array $facts): ?array
    {
        $current = $this->workFieldForUpdate($workFieldId);
        if ($current === null) {
            return null;
        }
        $at = now();
        $record = [
            'id' => $workFieldId,
            'code' => $facts['code'] ?? $current['code'],
            'label' => $facts['label'] ?? $current['label'],
            'active' => $facts['active'] ?? (bool) $current['active'],
        ];
        DB::table('tender_work_fields')->where('id', $workFieldId)->update([...$record, 'updated_at' => $at]);
        $action = $record['active'] ? 'tender.work-field.updated' : 'tender.work-field.retired';
        $this->record($facts, $action, $record, null, $workFieldId, null, null, $at);

        return $record;
    }

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>|null
     */
    public function createCriteriaVersion(string $projectId, string $workFieldId, array $facts): ?array
    {
        if ($this->projectForUpdate($projectId) === null || $this->workFieldForUpdate($workFieldId) === null) {
            return null;
        }
        $at = now();
        $version = (int) DB::table('tender_qualification_criteria_standards')->lockForUpdate()->max('version') + 1;
        $criteriaId = (string) Str::uuid();
        DB::table('tender_qualification_criteria_standards')->insert([
            'id' => $criteriaId, 'version' => $version, 'standard_document' => json_encode($facts['standard_document'], JSON_THROW_ON_ERROR), 'active' => true, 'created_at' => $at,
        ]);
        DB::table('tender_project_field_criteria_versions')->insert([
            'project_id' => $projectId,
            'work_field_id' => $workFieldId,
            'criteria_id' => $criteriaId,
            'criteria_version' => $version,
            'created_at' => $at,
        ]);
        $record = ['id' => $criteriaId, 'version' => $version, 'standard_document' => $facts['standard_document'], 'active' => true];
        $this->record($facts, 'tender.criteria-version.created', $record, $projectId, $workFieldId, $criteriaId, $version, $at);

        return $record;
    }

    /**
     * @param  array<string,mixed>  $facts
     * @return array<string,mixed>|null
     */
    public function activateCriteriaVersion(string $projectId, string $workFieldId, string $criteriaId, int $criteriaVersion, array $facts): ?array
    {
        if ($this->projectForUpdate($projectId) === null || $this->workFieldForUpdate($workFieldId) === null
            || ! DB::table('tender_project_field_criteria_versions')
                ->where([
                    'project_id' => $projectId,
                    'work_field_id' => $workFieldId,
                    'criteria_id' => $criteriaId,
                    'criteria_version' => $criteriaVersion,
                ])
                ->lockForUpdate()
                ->exists()
            || ! DB::table('tender_qualification_criteria_standards')->where(['id' => $criteriaId, 'version' => $criteriaVersion, 'active' => true])->lockForUpdate()->exists()) {
            return null;
        }
        $at = now();
        DB::table('tender_project_field_criteria')->updateOrInsert(
            ['project_id' => $projectId, 'work_field_id' => $workFieldId],
            ['criteria_id' => $criteriaId, 'criteria_version' => $criteriaVersion, 'updated_at' => $at, 'created_at' => $at],
        );
        $record = ['project_id' => $projectId, 'work_field_id' => $workFieldId, 'criteria_id' => $criteriaId, 'criteria_version' => $criteriaVersion];
        $this->record($facts, 'tender.criteria-version.activated', $record, $projectId, $workFieldId, $criteriaId, $criteriaVersion, $at);

        return $record;
    }

    public function setupWorkFields(): array
    {
        return DB::table('tender_work_fields')
            ->orderBy('label')
            ->orderBy('id')
            ->get(['id', 'code', 'label', 'active'])
            ->map(static fn (object $row): array => [
                'id' => (string) $row->id,
                'code' => (string) $row->code,
                'label' => (string) $row->label,
                'active' => (bool) $row->active,
            ])
            ->all();
    }

    public function criteriaVersionsForPair(string $projectId, string $workFieldId): array
    {
        $versions = DB::table('tender_project_field_criteria_versions as origin')
            ->join('tender_qualification_criteria_standards as standard', function ($join): void {
                $join->on('standard.id', '=', 'origin.criteria_id')
                    ->on('standard.version', '=', 'origin.criteria_version');
            })
            ->leftJoin('tender_project_field_criteria as selected', function ($join): void {
                $join->on('selected.project_id', '=', 'origin.project_id')
                    ->on('selected.work_field_id', '=', 'origin.work_field_id')
                    ->on('selected.criteria_id', '=', 'origin.criteria_id')
                    ->on('selected.criteria_version', '=', 'origin.criteria_version');
            })
            ->where('origin.project_id', $projectId)
            ->where('origin.work_field_id', $workFieldId)
            ->orderBy('origin.criteria_version')
            ->get([
                'origin.criteria_id',
                'origin.criteria_version',
                'standard.standard_document',
                DB::raw('CASE WHEN selected.criteria_id IS NULL THEN 0 ELSE 1 END AS is_active'),
            ])
            ->map(static fn (object $row): array => [
                'id' => (string) $row->criteria_id,
                'version' => (int) $row->criteria_version,
                'standard_document' => json_decode((string) $row->standard_document, true, 512, JSON_THROW_ON_ERROR),
                'active' => (bool) $row->is_active,
            ])
            ->all();
        $active = collect($versions)->firstWhere('active', true);

        return [
            'project_id' => $projectId,
            'work_field_id' => $workFieldId,
            'versions' => $versions,
            'active_version' => $active === null ? null : [
                'criteria_id' => $active['id'],
                'criteria_version' => $active['version'],
            ],
        ];
    }

    /**
     * @param  array<string,mixed>  $facts
     * @param  array<string,mixed>  $record
     */
    private function record(array $facts, string $action, array $record, ?string $projectId, ?string $workFieldId, ?string $criteriaId, ?int $criteriaVersion, \DateTimeInterface $at): void
    {
        $eventId = (string) Str::uuid();
        DB::table('tender_setup_commands')->insert(['command_id' => $facts['command_id'], 'actor_customer_account_id' => $facts['actor_id'], 'action' => $action, 'command_fingerprint' => $facts['fingerprint'], 'result' => json_encode($record, JSON_THROW_ON_ERROR), 'created_at' => $at]);
        DB::table('tender_setup_audits')->insert(['id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $facts['actor_id'], 'company_id' => $facts['company_id'], 'project_id' => $projectId, 'work_field_id' => $workFieldId, 'criteria_id' => $criteriaId, 'criteria_version' => $criteriaVersion, 'metadata' => json_encode(['record' => $record, 'roleReference' => $facts['role_reference']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => $criteriaId === null ? 'tender.work-field' : 'tender.qualification-criteria', 'aggregate_id' => $criteriaId ?? $workFieldId, 'scope_company_id' => $facts['company_id'], 'scope_project_id' => $projectId, 'payload' => json_encode(['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'tender', 'version' => '1.0.0'], 'source' => ['recordType' => $criteriaId === null ? 'tender.work-field' : 'tender.qualification-criteria', 'recordId' => $criteriaId ?? $workFieldId, 'businessVersion' => $criteriaVersion ?? 1], 'scope' => ['projectId' => $projectId, 'companyId' => $facts['company_id']], 'occurredAt' => $at->format(DATE_ATOM), 'recordedAt' => $at->format(DATE_ATOM), 'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => $facts['role_reference']], 'correlationId' => (string) Str::uuid(), 'causationId' => $facts['command_id'], 'payload' => ['kind' => 'workflow-transition', 'transition' => $action, 'result' => $record]], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
    }
}
