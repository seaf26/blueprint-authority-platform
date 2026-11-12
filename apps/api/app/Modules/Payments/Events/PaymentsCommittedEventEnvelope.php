<?php

namespace App\Modules\Payments\Events;

use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

final class PaymentsCommittedEventEnvelope
{
    /**
     * @param  array{recordType:string,recordId:string,businessVersion:int}  $ipcVersion
     * @param  array{projectId:string,companyId:string,contractId:string}  $scope
     * @return array<string,mixed>
     */
    public static function from(
        string $eventId,
        array $ipcVersion,
        array $scope,
        Carbon $occurredAt,
        string $actorId,
        string $role,
        string $commandId,
        string $transition,
        ?string $actorOrganisationId = null,
    ): array {
        return [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'payments-closeout', 'version' => '1.0.0'],
            'source' => $ipcVersion,
            'scope' => $scope,
            'occurredAt' => $occurredAt->toISOString(),
            'recordedAt' => $occurredAt->toISOString(),
            'attribution' => ['actorId' => $actorId, 'organisationId' => $actorOrganisationId ?? $scope['companyId'], 'roleReference' => $role],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $commandId,
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => $transition,
                'result' => $ipcVersion,
                'evidenceRefs' => [],
            ],
        ];
    }
}
