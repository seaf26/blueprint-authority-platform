<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignProjectDrawingPrefixRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentDesignProjectDrawingPrefixRepository implements DesignProjectDrawingPrefixRepository
{
    public function lockProject(string $projectId): void
    {
        DB::table('design_project_drawing_prefix_locks')->insertOrIgnore([
            'project_id' => $projectId, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('design_project_drawing_prefix_locks')->where('project_id', $projectId)->lockForUpdate()->first();
    }

    public function findForProject(string $projectId): ?array
    {
        $row = DB::table('design_project_drawing_prefixes')->where('project_id', $projectId)->first();

        return $row === null ? null : (array) $row;
    }

    public function findForProjectForUpdate(string $projectId): ?array
    {
        $row = DB::table('design_project_drawing_prefixes')->where('project_id', $projectId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function findCommand(string $commandId): ?array
    {
        $row = DB::table('design_project_drawing_prefix_commands')->where('command_id', $commandId)->first();

        return $row === null ? null : (array) $row;
    }

    /**
     * @return array<string, mixed>
     */
    public function create(array $attributes): array
    {
        $record = array_merge($attributes, ['id' => (string) Str::uuid(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('design_project_drawing_prefixes')->insert($record);

        return $record;
    }

    /**
     * @return array<string, mixed>
     */
    public function update(string $id, array $attributes): array
    {
        DB::table('design_project_drawing_prefixes')->where('id', $id)->update(array_merge($attributes, ['updated_at' => now()]));

        return (array) DB::table('design_project_drawing_prefixes')->where('id', $id)->first();
    }

    public function saveCommand(array $receipt): void
    {
        DB::table('design_project_drawing_prefix_commands')->insert(array_merge($receipt, ['created_at' => now()]));
    }

    public function recordChange(array $facts): void
    {
        $record = $facts['record'];
        $at = now();
        $eventId = (string) Str::uuid();
        $source = ['recordType' => 'design.project-drawing-prefix', 'recordId' => $record['id'], 'businessVersion' => (int) $record['business_revision']];
        $event = [
            'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'], 'source' => $source,
            'scope' => ['projectId' => $facts['project_id']], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => 'consultant-project-director'],
            'correlationId' => (string) Str::uuid(), 'causationId' => $facts['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'design.drawing-prefix.configure', 'result' => $source, 'evidenceRefs' => []],
        ];
        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'design.drawing-prefix.configure', 'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'], 'project_id' => $facts['project_id'], 'record_id' => $record['id'],
            'metadata' => json_encode(['prefix' => $record['prefix'], 'settings_version' => (int) $record['settings_version'], 'business_revision' => (int) $record['business_revision'], 'previous_prefix' => $facts['previous_prefix']], JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.project-drawing-prefix', 'aggregate_id' => $record['id'], 'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'], 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }
}
