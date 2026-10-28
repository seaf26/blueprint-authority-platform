<?php

namespace App\Modules\Foundation\Repositories\Eloquent;

use App\Modules\Foundation\Repositories\Contracts\SharedAuditEventRepository;
use Illuminate\Support\Facades\DB;

final class EloquentSharedAuditEventRepository implements SharedAuditEventRepository
{
    /** @param array<string,mixed> $event */
    public function append(array $event): void
    {
        $actor = $event['actor'];
        $scope = $event['scope'];
        $record = $event['record'];
        $occurredAt = $event['occurredAt'];
        $recordedAt = $event['recordedAt'];

        DB::table('shared_audit_events')->insert([
            'id' => $event['eventId'],
            'event_id' => $event['eventId'],
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'occurred_at' => $occurredAt->format('Y-m-d H:i:s.u'),
            'recorded_at' => $recordedAt->format('Y-m-d H:i:s.u'),
            'actor_id' => $actor['actorId'],
            'actor_organisation_id' => $actor['organisationId'],
            'actor_role_reference' => $actor['roleReference'],
            'actor_ip_address' => $actor['ipAddress'],
            'scope_kind' => $scope['kind'],
            'scope_company_id' => $scope['companyId'],
            'scope_project_id' => $scope['projectId'],
            'scope_tender_id' => $scope['tenderId'],
            'scope_contract_id' => $scope['contractId'],
            'record_type' => $record['recordType'],
            'record_id' => $record['recordId'],
            'before_version' => $record['beforeVersion'],
            'after_version' => $record['afterVersion'],
            'decision' => $event['decision'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'created_at' => $recordedAt->format('Y-m-d H:i:s.u'),
        ]);
    }
}
