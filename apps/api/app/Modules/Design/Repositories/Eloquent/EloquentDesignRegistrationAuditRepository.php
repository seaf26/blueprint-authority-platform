<?php

namespace App\Modules\Design\Repositories\Eloquent;

use App\Modules\Design\Models\DesignDrawing;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentDesignRegistrationAuditRepository
{
    public function record(DesignDrawing $drawing, string $actorId, string $companyId): void
    {
        $occurredAt = now();
        $eventId = (string) Str::uuid();
        $result = [
            'recordType' => 'design.drawing',
            'recordId' => $drawing->id,
            'businessVersion' => 1,
        ];
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'blueprint-authority-api', 'version' => '0.1.0'],
            'source' => $result,
            'scope' => ['projectId' => $drawing->project_id],
            'occurredAt' => $occurredAt->toISOString(),
            'recordedAt' => $occurredAt->toISOString(),
            'attribution' => [
                'actorId' => $actorId,
                'organisationId' => $companyId,
                'roleReference' => 'consultant-discipline-engineer',
            ],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $drawing->command_id,
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => 'design.drawing.register',
                'result' => $result,
                'evidenceRefs' => [],
            ],
        ];

        DB::table('design_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'design.drawing.register',
            'actor_customer_account_id' => $actorId,
            'company_id' => $companyId,
            'project_id' => $drawing->project_id,
            'record_id' => $drawing->id,
            'metadata' => json_encode([
                'discipline' => $drawing->discipline,
                'drawing_number' => $drawing->drawing_number,
                'record_version' => $drawing->record_version,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
        ]);

        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'design.drawing',
            'aggregate_id' => $drawing->id,
            'scope_company_id' => $companyId,
            'scope_project_id' => $drawing->project_id,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $occurredAt,
            'created_at' => $occurredAt,
            'updated_at' => $occurredAt,
        ]);
    }
}
