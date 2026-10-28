<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Repositories\Contracts\DesignProjectDisciplineRepository;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

final readonly class EloquentDesignProjectDisciplineRepository implements DesignProjectDisciplineRepository
{
    public function findForUpdate(string $projectId, string $discipline): ?array
    {
        $row = DB::table('design_project_disciplines')
            ->where('project_id', $projectId)
            ->where('discipline', $discipline)
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function findCommandReceipt(string $commandId): ?array
    {
        $row = DB::table('design_discipline_lead_commands')->where('command_id', $commandId)->first();

        return $row === null ? null : (array) $row;
    }

    /** @return Collection<int, stdClass> */
    public function listForProject(string $projectId): Collection
    {
        return DB::table('design_project_disciplines')->where('project_id', $projectId)->orderBy('discipline')->get();
    }

    public function create(array $attributes): array
    {
        $record = array_merge($attributes, [
            'id' => (string) Str::uuid(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('design_project_disciplines')->insert($record);

        return $record;
    }

    public function update(string $id, array $attributes): array
    {
        DB::table('design_project_disciplines')->where('id', $id)->update(array_merge($attributes, ['updated_at' => now()]));

        return (array) DB::table('design_project_disciplines')->where('id', $id)->first();
    }

    public function assignLead(string $projectId, string $customerAccountId, string $discipline): void
    {
        $existing = DB::table('design_discipline_assignments')
            ->where('project_id', $projectId)
            ->where('customer_account_id', $customerAccountId)
            ->where('discipline', $discipline)
            ->lockForUpdate()
            ->first();

        if ($existing === null) {
            DB::table('design_discipline_assignments')->insert([
                'id' => (string) Str::uuid(),
                'project_id' => $projectId,
                'customer_account_id' => $customerAccountId,
                'discipline' => $discipline,
                'status' => 'active',
                'record_version' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            return;
        }

        DB::table('design_discipline_assignments')->where('id', $existing->id)->update([
            'status' => 'active',
            'record_version' => $existing->record_version + 1,
            'updated_at' => now(),
        ]);
    }

    public function deactivateLead(string $projectId, string $customerAccountId, string $discipline): void
    {
        DB::table('design_discipline_assignments')
            ->where('project_id', $projectId)
            ->where('customer_account_id', $customerAccountId)
            ->where('discipline', $discipline)
            ->where('status', 'active')
            ->update(['status' => 'inactive', 'record_version' => DB::raw('record_version + 1'), 'updated_at' => now()]);
    }

    public function saveCommandReceipt(array $receipt): void
    {
        DB::table('design_discipline_lead_commands')->insert(array_merge($receipt, ['created_at' => now()]));
    }

    /** @param array{action: string, actorId: string, companyId: string, projectId: string, recordId: string, commandId: string, metadata: array<string, mixed>, result: array<string, mixed>} $eventFacts */
    public function recordChange(array $eventFacts): void
    {
        $occurredAt = now();
        $eventId = (string) Str::uuid();
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'blueprint-authority-api', 'version' => '0.1.0'],
            'source' => [
                'recordType' => 'design.discipline-package',
                'recordId' => $eventFacts['recordId'],
                'businessVersion' => (int) $eventFacts['result']['business_revision'],
            ],
            'scope' => ['projectId' => $eventFacts['projectId']],
            'occurredAt' => $occurredAt->toISOString(),
            'recordedAt' => $occurredAt->toISOString(),
            'attribution' => [
                'actorId' => $eventFacts['actorId'],
                'organisationId' => $eventFacts['companyId'],
                'roleReference' => 'consultant-project-director',
            ],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $eventFacts['commandId'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => $eventFacts['action'],
                'result' => [
                    'recordType' => 'design.discipline-package',
                    'recordId' => $eventFacts['recordId'],
                    'businessVersion' => (int) $eventFacts['result']['business_revision'],
                ],
                'evidenceRefs' => [],
            ],
        ];

        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $eventFacts['action'],
            'actor_customer_account_id' => $eventFacts['actorId'],
            'company_id' => $eventFacts['companyId'],
            'project_id' => $eventFacts['projectId'],
            'record_id' => $eventFacts['recordId'],
            'metadata' => json_encode($eventFacts['metadata'], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
        ]);
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.discipline-package',
            'aggregate_id' => $eventFacts['recordId'],
            'scope_company_id' => $eventFacts['companyId'],
            'scope_project_id' => $eventFacts['projectId'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);
    }
}
