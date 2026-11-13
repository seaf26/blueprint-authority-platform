<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignDependencyRepository;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final readonly class EloquentDesignDependencyRepository implements DesignDependencyRepository
{
    public function findCommandReceipt(string $commandId, bool $lock = false): ?array
    {
        $query = DB::table('design_dependency_commands')->where('command_id', $commandId);
        if ($lock) {
            $query->lockForUpdate();
        }
        $row = $query->first();

        return $row === null ? null : (array) $row;
    }

    public function create(array $dependency): array
    {
        $record = array_merge($dependency, [
            'id' => (string) Str::uuid(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_dependencies')->insert($record);

        return $record;
    }

    public function findForProject(string $projectId, string $dependencyId, bool $lock = false): ?array
    {
        $query = DB::table('design_dependencies')
            ->where('project_id', $projectId)
            ->where('id', $dependencyId);
        if ($lock) {
            $query->lockForUpdate();
        }
        $record = $query->first();

        return $record === null ? null : (array) $record;
    }

    public function close(string $projectId, string $dependencyId, int $expectedRecordVersion, array $closure): ?array
    {
        $updated = DB::table('design_dependencies')
            ->where('project_id', $projectId)
            ->where('id', $dependencyId)
            ->where('status', 'open')
            ->where('record_version', $expectedRecordVersion)
            ->update(array_merge($closure, ['updated_at' => now()]));

        return $updated === 1 ? $this->findForProject($projectId, $dependencyId) : null;
    }

    public function saveCommandReceipt(array $receipt): void
    {
        DB::table('design_dependency_commands')->insert(array_merge($receipt, ['created_at' => now()]));
    }

    /** @return Collection<int, stdClass> */
    public function listForProject(string $projectId): Collection
    {
        return DB::table('design_dependencies')
            ->where('project_id', $projectId)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();
    }

    public function recordChange(array $facts): void
    {
        $record = $facts['record'];
        $occurredAt = now();
        $eventId = (string) Str::uuid();
        $action = $facts['action'] ?? 'design.dependency.record';
        $result = [
            'recordType' => 'design.dependency',
            'recordId' => $record['id'],
            'businessVersion' => (int) $record['business_revision'],
        ];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'design', 'version' => '0.1.0'],
            'source' => $result,
            'scope' => ['projectId' => $facts['projectId']],
            'occurredAt' => $occurredAt->toISOString(),
            'recordedAt' => $occurredAt->toISOString(),
            'attribution' => [
                'actorId' => $facts['actorId'],
                'organisationId' => $facts['companyId'],
                'roleReference' => 'consultant-project-director',
            ],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['commandId'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => $action,
                'result' => $result,
                'evidenceRefs' => [],
            ],
        ];

        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $facts['actorId'],
            'company_id' => $facts['companyId'],
            'project_id' => $facts['projectId'],
            'record_id' => $record['id'],
            'metadata' => json_encode([
                'upstream_discipline' => $record['upstream_discipline'],
                'blocked_discipline' => $record['blocked_discipline'],
                'responsible_customer_account_id' => $record['responsible_customer_account_id'],
                'status' => $record['status'],
                'record_version' => $record['record_version'],
                'resolution' => $record['resolution'] ?? null,
                'closed_by_customer_account_id' => $record['closed_by_customer_account_id'] ?? null,
                'closed_at' => $record['closed_at'] ?? null,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.dependency',
            'aggregate_id' => $record['id'],
            'scope_company_id' => $facts['companyId'],
            'scope_project_id' => $facts['projectId'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);
    }
}
