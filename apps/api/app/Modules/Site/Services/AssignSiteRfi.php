<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Routes an RFI without changing its original question or granting either actor authority. */
final readonly class AssignSiteRfi
{
    private const ASSIGNER_ROLES = ['consultant-document-controller'];

    private const ASSIGNEE_ROLES = ['execution-site-engineer', 'execution-resident-engineer'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private CustomerAccountRepository $accounts, private SiteContractSourceReader $contracts, private SiteRfiRepository $rfis, private RecordSiteNotification $notifications) {}

    /** @param array{command_id:string,rfi_id:string,contract_id:string,business_version:int,assigned_account_id:string} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if ($contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
                || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
            if (! $this->access->allows(new ScopedAccessRequest($actor->id, 'site.rfi.assign', $scope, AppointmentRequirement::Execution, now(), self::ASSIGNER_ROLES, phase: 'Execution', recordState: 'submitted'))) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => 'site.rfi.assign', 'command' => $input], JSON_THROW_ON_ERROR));
            $rfi = $this->rfis->rfiForUpdate($input['rfi_id']);
            $assignee = $this->accounts->findWithCompany($input['assigned_account_id']);
            $isNewCommandSource = $rfi !== null && $rfi->state === 'submitted' && (int) $rfi->business_version === $input['business_version'];
            $isReplayCommandSource = $rfi !== null && $rfi->state === 'routed' && (int) $rfi->business_version === $input['business_version'] + 1;
            if ($rfi === null || $rfi->contract_id !== $contract->id || $rfi->project_id !== $contract->projectId
                || (! $isNewCommandSource && ! $isReplayCommandSource) || $assignee === null || $assignee->status !== 'active'
                || ! $this->access->allows(new ScopedAccessRequest($assignee->id, 'site.rfi.receive', $scope, AppointmentRequirement::Execution, now(), self::ASSIGNEE_ROLES, phase: 'Execution', recordState: 'routed'))) {
                return ['status' => 'source-changed'];
            }
            $appointmentId = $this->contracts->activeExecutionAppointmentId($assignee->company_id, $contract->projectId, $contract->id, now());
            if ($appointmentId === null) {
                return ['status' => 'source-changed'];
            }
            $routes = $this->rfis->routes($rfi->id);
            $latestRoute = $routes === [] ? null : $routes[count($routes) - 1];
            if ($isReplayCommandSource && ($latestRoute === null || $latestRoute->assigned_by_customer_account_id !== $actor->id
                || $latestRoute->assigned_to_customer_account_id !== $assignee->id || $latestRoute->execution_appointment_id !== $appointmentId
                || (int) $latestRoute->business_version !== $input['business_version'] + 1)) {
                return ['status' => 'source-changed'];
            }
            $prior = $this->rfis->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                $persisted = json_decode((string) $prior->result, true);
                if ($prior->action !== 'assign' || $prior->rfi_id !== $rfi->id || ! $isReplayCommandSource || $prior->actor_customer_account_id !== $actor->id
                    || ! hash_equals($prior->command_fingerprint, $fingerprint) || ! is_array($persisted)
                    || ! Json::sameValue($persisted['record_ref'] ?? null, ['recordType' => 'site-rfi', 'recordId' => $rfi->id, 'businessVersion' => $input['business_version'] + 1])
                    || ! Json::sameValue($persisted['routeRef'] ?? null, ['recordType' => 'site-rfi-route', 'recordId' => $latestRoute->id, 'businessVersion' => $input['business_version'] + 1])) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $this->historical($prior->result)];
            }
            if (! $isNewCommandSource) {
                return ['status' => 'source-changed'];
            }
            $at = now();
            $routeId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            if (! $this->rfis->markRfiState($rfi, 'routed', $input['business_version'] + 1, $at)) {
                throw new RuntimeException('The Site RFI changed while being routed.');
            }
            $this->rfis->createRoute(['id' => $routeId, 'rfi_id' => $rfi->id, 'assigned_by_customer_account_id' => $actor->id, 'assigned_by_company_id' => $actor->company_id, 'assigned_to_customer_account_id' => $assignee->id, 'assigned_to_company_id' => $assignee->company_id, 'execution_appointment_id' => $appointmentId, 'assigned_at' => $at, 'business_version' => $input['business_version'] + 1, 'created_at' => $at]);
            $result = ['outcome' => 'committed', 'state' => 'routed', 'record_ref' => ['recordType' => 'site-rfi', 'recordId' => $rfi->id, 'businessVersion' => $input['business_version'] + 1], 'routeRef' => ['recordType' => 'site-rfi-route', 'recordId' => $routeId, 'businessVersion' => $input['business_version'] + 1]];
            $source = ['record_type' => 'site.rfi', 'record_id' => $rfi->id, 'business_version' => $input['business_version'] + 1];
            $targetPath = '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-rfi-response-'.$rfi->id;
            $this->rfis->createCommand(['command_id' => $input['command_id'], 'rfi_id' => $rfi->id, 'action' => 'assign', 'actor_customer_account_id' => $actor->id, 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at]);
            $this->rfis->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.rfi.assign', 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'project_id' => $contract->projectId, 'record_id' => $rfi->id, 'metadata' => json_encode(['routeId' => $routeId, 'assignedAccountId' => $assignee->id, 'appointmentId' => $appointmentId], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            $this->rfis->appendOutboxMessage($this->outbox($eventId, $contract->projectId, $actor->id, $actor->company_id, $input['command_id'], $rfi->id, $input['business_version'] + 1, 'site.rfi.assign', $at));
            $this->rfis->appendOutboxMessage($this->inAppNotificationOutbox($eventId, $contract->projectId, $contract->id, $contract->businessVersion, $actor->company_id, $rfi->id, $input['business_version'] + 1, $assignee->id, $rfi->subject, $targetPath, $at));
            $this->notifications->record(
                $eventId, $assignee->id, $contract->projectId, $contract->id, 'assigned', $rfi->subject,
                $targetPath, 'site.rfi.receive', true, null, $at, $source,
            );

            return ['status' => 'routed', 'result' => $result];
        }, 3);
    }

    /** @return array<string,mixed> */
    private function historical(string $result): array
    {
        $value = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($value)) {
            throw new RuntimeException('Invalid persisted Site RFI result.');
        } $value['outcome'] = 'historical-result';

        return $value;
    }

    /** @return array<string,mixed> */
    private function outbox(string $eventId, string $projectId, string $actorId, string $companyId, string $commandId, string $rfiId, int $version, string $transition, Carbon $at): array
    {
        $ref = ['recordType' => 'site-rfi', 'recordId' => $rfiId, 'businessVersion' => $version];
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $ref, 'scope' => ['projectId' => $projectId], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'consultant-document-controller'], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $ref, 'evidenceRefs' => []]];

        return ['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.rfi', 'aggregate_id' => $rfiId, 'scope_company_id' => $companyId, 'scope_project_id' => $projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at];
    }

    /** @return array<string,mixed> */
    private function inAppNotificationOutbox(string $sourceEventKey, string $projectId, string $contractId, int $contractBusinessVersion, string $companyId, string $rfiId, int $rfiBusinessVersion, string $recipientAccountId, string $title, string $targetPath, Carbon $at): array
    {
        return [
            'id' => (string) Str::uuid(),
            'event_id' => (string) Str::uuid(),
            'event_type' => 'communications.in-app.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.rfi',
            'aggregate_id' => $rfiId,
            'scope_company_id' => $companyId,
            'scope_project_id' => $projectId,
            'payload' => json_encode(['in_app_notification' => [
                'source_event_key' => $sourceEventKey,
                'recipient_account_id' => $recipientAccountId,
                'project_id' => $projectId,
                'contract_id' => $contractId,
                'contract_business_version' => $contractBusinessVersion,
                'source' => ['record_type' => 'site.rfi', 'record_id' => $rfiId, 'business_version' => $rfiBusinessVersion],
                'category' => 'assigned',
                'title' => $title,
                'target_path' => $targetPath,
                'required_permission_id' => 'site.rfi.receive',
                'requires_execution_appointment' => true,
                'discipline' => null,
                'record_state' => 'routed',
            ]], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ];
    }
}
