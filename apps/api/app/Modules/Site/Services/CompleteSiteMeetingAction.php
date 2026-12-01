<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Events\SiteCommittedEventEnvelope;
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Records evidence-backed completion only for the currently assigned, scoped action owner. */
final readonly class CompleteSiteMeetingAction
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteMeetingMinutesRepository $minutes,
        private RecordSiteNotification $notifications,
    ) {}

    /** @param array{command_id:string,minutes_id:string,minutes_business_version:int,action_id:string,action_business_version:int,evidence_file_version_ids:list<string>} $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $account = $currentAccount;
            $minutes = $this->minutes->minutesForUpdate($input['minutes_id']);
            if ($minutes === null || (int) $minutes->business_version !== $input['minutes_business_version']) {
                return ['status' => 'inaccessible'];
            }
            $contract = $this->contracts->contractForSiteForUpdate($minutes->contract_id);
            if (! $this->availableContract($contract) || $contract->projectId !== $minutes->project_id
                || (int) $minutes->contract_business_version !== $contract->businessVersion
                || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'inaccessible'];
            }
            $request = new ScopedAccessRequest(
                $account->id, 'site.meeting.action.complete', ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None, now(), phase: 'Execution',
            );
            $roles = $this->access->authorizedRoleIds($request);
            if ($roles === []) {
                return ['status' => 'denied'];
            }

            $action = $this->minutes->actionForUpdate($input['action_id']);
            if ($action === null || $action->meeting_minutes_id !== $minutes->id
                || (int) $action->meeting_minutes_business_version !== $input['minutes_business_version']
                || (int) $action->business_version !== $input['action_business_version']) {
                return ['status' => 'inaccessible'];
            }
            if ($action->owner_customer_account_id !== $account->id || $action->owner_company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $evidence = $this->exactEvidence($input['evidence_file_version_ids'], $action, $contract, $account->id, $account->company_id);
            if ($evidence === null) {
                return ['status' => 'source-changed'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->minutes->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id || $prior->meeting_minutes_id !== $minutes->id
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $completedEvidence = json_decode($action->completion_evidence_file_version_ids ?? '[]', true, 512, JSON_THROW_ON_ERROR);
                $result = $this->historicalResult($prior->result);
                if ($action->completed_by_customer_account_id !== $account->id || $action->completed_by_company_id !== $account->company_id
                    || $action->completed_at === null || ! Json::sameValue($completedEvidence, $input['evidence_file_version_ids'])
                    || ($result['ref']['recordId'] ?? null) !== $action->id || ($result['ref']['businessVersion'] ?? null) !== (int) $action->business_version
                    || ($result['completionEvidenceFileVersionIds'] ?? null) !== $input['evidence_file_version_ids']) {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($action->completed_at !== null) {
                return ['status' => 'already-completed'];
            }

            $at = now();
            $this->minutes->createCompletion([
                'action_id' => $action->id, 'completion_evidence_file_version_ids' => json_encode($input['evidence_file_version_ids'], JSON_THROW_ON_ERROR),
                'completed_by_customer_account_id' => $account->id, 'completed_by_company_id' => $account->company_id,
                'completed_at' => $at, 'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint, 'created_at' => $at,
            ]);
            $actionRef = ['recordType' => 'site-meeting-action', 'recordId' => $action->id, 'businessVersion' => (int) $action->business_version];
            $result = [
                'outcome' => 'committed', 'ref' => $actionRef, 'state' => 'completed',
                'completionEvidenceFileVersionIds' => $input['evidence_file_version_ids'], 'completedAt' => $at->toISOString(),
            ];
            $eventId = (string) Str::uuid();
            $this->minutes->createCommand([
                'command_id' => $input['command_id'], 'command_type' => 'site.meeting.action.complete',
                'meeting_minutes_id' => $minutes->id, 'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->minutes->appendAudit([
                'id' => (string) Str::uuid(), 'action' => 'site.meeting.action.complete', 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $action->id,
                'metadata' => json_encode(['contractId' => $contract->id, 'minutesId' => $minutes->id, 'evidenceFileVersionIds' => $input['evidence_file_version_ids']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $source = ['record_type' => 'site-meeting-action', 'record_id' => $action->id, 'business_version' => (int) $action->business_version];
            $targetPath = '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'&meetingMinutesId='.$minutes->id.'#site-meeting-minutes';
            $this->minutes->appendOutboxMessage($this->outbox(
                $eventId, $contract, $account->id, $account->company_id, $input['command_id'], $actionRef, $actionRef,
                'site.meeting.action.complete', $input['evidence_file_version_ids'], $roles[0], $at,
            ));
            $this->minutes->appendOutboxMessage($this->inAppNotificationOutbox(
                $eventId, $contract, $account->company_id, $action, $minutes, $targetPath, $at,
            ));
            foreach (array_unique([$action->owner_customer_account_id, $minutes->issued_by_customer_account_id]) as $recipientAccountId) {
                $this->minutes->appendOutboxMessage($this->projectNotificationOutbox(
                    $eventId, $contract, $account->company_id, $recipientAccountId, $action, $minutes, $at,
                ));
            }
            $this->notifications->record(
                $eventId, $minutes->issued_by_customer_account_id, $contract->projectId, $contract->id, 'approved',
                'A meeting action was completed.', $targetPath, 'site.meeting.read', false, null, $at, $source,
                'meeting-action-completed',
            );

            return ['status' => 'completed', 'result' => $result];
        }, 3);
    }

    private function availableContract(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    /** @param list<string> $ids
     * @return list<array{fileVersionId:string}>|null
     */
    private function exactEvidence(array $ids, object $action, SiteContractSnapshot $contract, string $actorId, string $companyId): ?array
    {
        if ($ids === [] || count($ids) !== count(array_unique($ids))) {
            return null;
        }
        $refs = [];
        foreach ($ids as $id) {
            $version = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                $id, $contract->projectId, $companyId, $contract->id, 'site-meeting-action', $action->id, (int) $action->business_version,
            );
            if ($version === null || $version->uploaderActorId !== $actorId) {
                return null;
            }
            $refs[] = ['fileVersionId' => $version->id];
        }

        return $refs;
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $actorId, 'commandType' => 'site.meeting.action.complete', 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Site meeting command result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }

    /** @param array<string,mixed> $source
     * @param  array<string,mixed>  $result
     * @param  list<string>  $evidenceFileVersionIds
     * @return array<string,mixed>
     */
    private function outbox(string $eventId, SiteContractSnapshot $contract, string $actorId, string $companyId, string $commandId, array $source, array $result, string $transition, array $evidenceFileVersionIds, string $roleReference, Carbon $at): array
    {
        $event = SiteCommittedEventEnvelope::from([
            'eventId' => $eventId, 'source' => $source,
            'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
            'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => $roleReference],
            'correlationId' => (string) Str::uuid(), 'causationId' => $commandId,
            'payload' => [
                'transition' => $transition, 'result' => $result,
                'evidenceRefs' => array_map(static fn (string $id): array => ['fileVersionId' => $id], $evidenceFileVersionIds),
            ],
        ]);

        return [
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'site.meeting-action', 'aggregate_id' => $result['recordId'], 'scope_company_id' => $companyId,
            'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ];
    }

    /** @return array<string,mixed> */
    private function inAppNotificationOutbox(string $sourceEventKey, SiteContractSnapshot $contract, string $companyId, object $action, object $minutes, string $targetPath, Carbon $at): array
    {
        return [
            'id' => (string) Str::uuid(),
            'event_id' => (string) Str::uuid(),
            'event_type' => 'communications.in-app.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.meeting-action',
            'aggregate_id' => $action->id,
            'scope_company_id' => $companyId,
            'scope_project_id' => $contract->projectId,
            'payload' => json_encode(['in_app_notification' => [
                'source_event_key' => $sourceEventKey,
                'recipient_account_id' => $minutes->issued_by_customer_account_id,
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion,
                'source' => ['record_type' => 'site-meeting-action', 'record_id' => $action->id, 'business_version' => (int) $action->business_version],
                'meeting_minutes' => ['record_id' => $minutes->id, 'business_version' => (int) $minutes->business_version],
                'category' => 'approved',
                'title' => 'A meeting action was completed.',
                'system_notice_code' => 'meeting-action-completed',
                'target_path' => $targetPath,
                'required_permission_id' => 'site.meeting.read',
                'requires_execution_appointment' => false,
                'discipline' => null,
                'record_state' => 'completed',
            ]], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ];
    }

    /** @return array<string,mixed> */
    private function projectNotificationOutbox(string $sourceEventId, SiteContractSnapshot $contract, string $scopeCompanyId, string $recipientAccountId, object $action, object $minutes, Carbon $at): array
    {
        return [
            'id' => (string) Str::uuid(),
            'event_id' => (string) Str::uuid(),
            'event_type' => 'communications.project-notification.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.meeting-action',
            'aggregate_id' => $action->id,
            'scope_company_id' => $scopeCompanyId,
            'scope_project_id' => $contract->projectId,
            'payload' => json_encode(['project_notification' => [
                'source_event_id' => $sourceEventId,
                'recipient_account_id' => $recipientAccountId,
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'source_record_id' => $action->id,
                'source_business_version' => (int) $action->business_version,
                'meeting_minutes_id' => $minutes->id,
                'meeting_minutes_business_version' => (int) $minutes->business_version,
                'source_type' => SiteMeetingActionProjectNotificationResolver::SOURCE_TYPE,
            ]], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ];
    }
}
