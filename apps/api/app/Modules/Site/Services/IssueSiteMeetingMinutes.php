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
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Issues immutable meeting minutes and action records within the current Contract scope. */
final readonly class IssueSiteMeetingMinutes
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteMeetingMinutesRepository $minutes,
        private RecordSiteNotification $notifications,
    ) {}

    /** @param array<string,mixed> $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        return $this->executeCommand($user, $input, false);
    }

    /** @param array<string,mixed> $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function executeFollowUp(User $user, array $input): array
    {
        return $this->executeCommand($user, $input, true);
    }

    /** @param array<string,mixed> $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function executeCommand(User $user, array $input, bool $followUp): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input, $followUp): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->availableContract($contract)
                || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->authorized($account->id, $contract)) {
                return ['status' => 'denied'];
            }

            $commandType = $followUp ? 'site.meeting.followup.issue' : 'site.meeting.issue';
            $fingerprint = $this->fingerprint($account->id, $commandType, $input);
            $existingMinutes = $this->minutes->minutesForUpdate($input['minutes_id']);
            $prior = $this->minutes->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $account->id
                    || $prior->command_type !== $commandType
                    || $prior->meeting_minutes_id !== $input['minutes_id']
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                if (! $this->issuedMinutesMatch($existingMinutes, $contract, $account->id, $account->company_id, $input)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $this->historicalResult($prior->result)];
            }

            $superseded = null;
            if ($followUp) {
                $superseded = $this->minutes->minutesForUpdate($input['supersedes_minutes_id']);
                if ($superseded === null || $superseded->contract_id !== $contract->id
                    || $superseded->project_id !== $contract->projectId
                    || (int) $superseded->contract_business_version !== $contract->businessVersion
                    || (int) $superseded->business_version !== $input['supersedes_business_version']) {
                    return ['status' => 'source-changed'];
                }
            }

            if ($input['business_version'] !== 1 || $existingMinutes !== null
                || ! $this->uniqueActionIds($input['actions']) || ! $this->activeContractAccounts($input['attendee_account_ids'], $contract)
                || ! $this->activeContractAccounts($input['required_signature_account_ids'], $contract)
                || ! $this->actionsHaveActiveOwners($input['actions'], $contract)
                || ! $this->issuedFilesAreExact($input['issued_file_version_ids'], $contract, $account->id, $account->company_id, $input['minutes_id'])) {
                return ['status' => 'source-changed'];
            }

            $at = now();
            $supersedesRef = $superseded === null ? null : $this->minutesRef($superseded->id, (int) $superseded->business_version);
            $this->persistMinutes(
                $contract, $account->id, $account->company_id, $input,
                $superseded?->id, $superseded === null ? null : (int) $superseded->business_version, $at,
            );
            $result = $this->projection($input, $account->id, $at, $supersedesRef);
            $eventId = (string) Str::uuid();
            $this->minutes->createCommand([
                'command_id' => $input['command_id'], 'command_type' => $commandType,
                'meeting_minutes_id' => $input['minutes_id'], 'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $this->minutes->appendAudit([
                'id' => (string) Str::uuid(), 'action' => $commandType, 'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $input['minutes_id'],
                'metadata' => json_encode(['contractId' => $contract->id, 'businessVersion' => 1, 'supersedesMinutesRef' => $supersedesRef], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'created_at' => $at,
            ]);
            $this->minutes->appendOutboxMessage($this->outbox(
                $eventId, $contract, $account->id, $account->company_id, $input['command_id'],
                $supersedesRef ?? $result['ref'], $result['ref'], $commandType, $at,
            ));
            foreach ($input['actions'] as $action) {
                $this->notifications->record(
                    $eventId, $action['owner_account_id'], $contract->projectId, $contract->id, 'assigned', $action['title'],
                    '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-meeting-action-'.$action['id'],
                    'site.meeting.action.complete', false, null, $at,
                    ['record_type' => 'site-meeting-action', 'record_id' => $action['id'], 'business_version' => 1],
                );
            }

            return ['status' => 'issued', 'result' => $result];
        }, 3);
    }

    private function availableContract(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    /** @param array<string,mixed> $input */
    private function issuedMinutesMatch(?object $minutes, SiteContractSnapshot $contract, string $accountId, string $companyId, array $input): bool
    {
        if ($minutes === null || $minutes->project_id !== $contract->projectId || $minutes->contract_id !== $contract->id
            || (int) $minutes->contract_business_version !== $contract->businessVersion
            || $minutes->issued_by_customer_account_id !== $accountId || $minutes->issued_by_company_id !== $companyId
            || (int) $minutes->business_version !== $input['business_version']
            || $minutes->meeting_type !== $input['meeting_type'] || $minutes->meeting_date !== $input['meeting_date']
            || $minutes->attendee_account_ids !== $input['attendee_account_ids'] || $minutes->agenda !== $input['agenda']
            || $minutes->decisions !== $input['decisions'] || $minutes->issued_file_version_ids !== $input['issued_file_version_ids']
            || $minutes->required_signature_account_ids !== $input['required_signature_account_ids']
            || $minutes->supersedes_minutes_id !== ($input['supersedes_minutes_id'] ?? null)
            || ($minutes->supersedes_business_version === null ? null : (int) $minutes->supersedes_business_version) !== ($input['supersedes_business_version'] ?? null)) {
            return false;
        }

        $persistedActions = $this->minutes->actionsForMinutes($minutes->id);
        if (count($persistedActions) !== count($input['actions'])) {
            return false;
        }
        $expectedActions = $input['actions'];
        usort($expectedActions, static fn (array $first, array $second): int => [$first['due_date'], $first['id']] <=> [$second['due_date'], $second['id']]);
        foreach ($expectedActions as $index => $action) {
            $persisted = $persistedActions[$index] ?? null;
            if ($persisted === null || $persisted->id !== $action['id'] || $persisted->title !== $action['title']
                || $persisted->owner_customer_account_id !== $action['owner_account_id'] || $persisted->due_date !== $action['due_date']
                || (int) $persisted->business_version !== 1) {
                return false;
            }
        }

        return true;
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId, 'site.meeting.issue', ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution, now(), ['execution-resident-engineer'], phase: 'Execution',
        ));
    }

    /** @param list<array<string,mixed>> $actions */
    private function uniqueActionIds(array $actions): bool
    {
        $ids = array_map(static fn (array $action): string => $action['id'], $actions);

        return count($ids) === count(array_unique($ids));
    }

    /** @param list<string> $accountIds */
    private function activeContractAccounts(array $accountIds, SiteContractSnapshot $contract): bool
    {
        foreach (array_unique($accountIds) as $accountId) {
            $account = $this->authority->activeCustomerAccountForId($accountId);
            if ($account === null || ! $this->companyBelongsToContract($account->company_id, $contract)) {
                return false;
            }
        }

        return true;
    }

    /** @param list<array<string,mixed>> $actions */
    private function actionsHaveActiveOwners(array $actions, SiteContractSnapshot $contract): bool
    {
        return $this->activeContractAccounts(array_map(static fn (array $action): string => $action['owner_account_id'], $actions), $contract);
    }

    private function companyBelongsToContract(string $companyId, SiteContractSnapshot $contract): bool
    {
        return $companyId === $contract->ownerCompanyId || $companyId === $contract->awardedCompanyId
            || $this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) !== null;
    }

    /** @param list<string> $ids */
    private function issuedFilesAreExact(array $ids, SiteContractSnapshot $contract, string $accountId, string $companyId, string $minutesId): bool
    {
        if (count($ids) !== count(array_unique($ids))) {
            return false;
        }
        foreach ($ids as $id) {
            $version = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                $id, $contract->projectId, $companyId, $contract->id, 'site-meeting-minutes', $minutesId, 1,
            );
            if ($version === null || $version->uploaderActorId !== $accountId) {
                return false;
            }
        }

        return true;
    }

    /** @param array<string,mixed> $input */
    private function persistMinutes(
        SiteContractSnapshot $contract,
        string $actorId,
        string $companyId,
        array $input,
        ?string $supersedesId,
        ?int $supersedesVersion,
        Carbon $at,
    ): void {
        $this->minutes->createMinutes([
            'id' => $input['minutes_id'], 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
            'contract_business_version' => $contract->businessVersion, 'meeting_type' => $input['meeting_type'],
            'meeting_date' => $input['meeting_date'], 'attendee_account_ids' => json_encode($input['attendee_account_ids'], JSON_THROW_ON_ERROR),
            'agenda' => $input['agenda'], 'decisions' => json_encode($input['decisions'], JSON_THROW_ON_ERROR),
            'issued_file_version_ids' => json_encode($input['issued_file_version_ids'], JSON_THROW_ON_ERROR),
            'required_signature_account_ids' => json_encode($input['required_signature_account_ids'], JSON_THROW_ON_ERROR),
            'issued_by_customer_account_id' => $actorId, 'issued_by_company_id' => $companyId, 'issued_at' => $at,
            'supersedes_minutes_id' => $supersedesId, 'supersedes_business_version' => $supersedesVersion,
            'business_version' => $input['business_version'], 'record_version' => 1, 'created_at' => $at,
        ]);
        foreach ($input['actions'] as $action) {
            $owner = $this->authority->activeCustomerAccountForId($action['owner_account_id']);
            if ($owner === null) {
                throw new RuntimeException('The assigned meeting action owner is no longer active.');
            }
            $this->minutes->createAction([
                'id' => $action['id'], 'meeting_minutes_id' => $input['minutes_id'],
                'meeting_minutes_business_version' => $input['business_version'], 'title' => $action['title'],
                'owner_customer_account_id' => $owner->id, 'owner_company_id' => $owner->company_id,
                'due_date' => $action['due_date'], 'business_version' => 1, 'created_at' => $at,
            ]);
        }
    }

    /** @param array<string,mixed> $input
     * @param  array{recordType:string,recordId:string,businessVersion:int}|null  $supersedes
     * @return array<string,mixed>
     */
    private function projection(array $input, string $issuerId, Carbon $at, ?array $supersedes): array
    {
        return [
            'outcome' => 'committed',
            'ref' => ['recordType' => 'site-meeting-minutes', 'recordId' => $input['minutes_id'], 'businessVersion' => $input['business_version']],
            'contractId' => $input['contract_id'], 'meetingType' => $input['meeting_type'], 'meetingDate' => $input['meeting_date'],
            'attendeeAccountIds' => $input['attendee_account_ids'], 'agenda' => $input['agenda'], 'decisions' => $input['decisions'],
            'actions' => array_map(static fn (array $action): array => [
                'ref' => ['recordType' => 'site-meeting-action', 'recordId' => $action['id'], 'businessVersion' => 1],
                'title' => $action['title'], 'ownerAccountId' => $action['owner_account_id'], 'dueDate' => $action['due_date'],
                'state' => 'open', 'completionEvidenceFileVersionIds' => [], 'completedAt' => null,
            ], $input['actions']),
            'issuedFileVersionIds' => $input['issued_file_version_ids'], 'requiredSignatureAccountIds' => $input['required_signature_account_ids'],
            'issuedByAccountId' => $issuerId, 'issuedAt' => $at->toISOString(), 'supersedesMinutesRef' => $supersedes,
        ];
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, string $commandType, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $actorId, 'commandType' => $commandType, 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function minutesRef(string $id, int $version): array
    {
        return ['recordType' => 'site-meeting-minutes', 'recordId' => $id, 'businessVersion' => $version];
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
     * @return array<string,mixed>
     */
    private function outbox(string $eventId, SiteContractSnapshot $contract, string $actorId, string $companyId, string $commandId, array $source, array $result, string $transition, Carbon $at): array
    {
        $event = SiteCommittedEventEnvelope::from([
            'eventId' => $eventId, 'source' => $source,
            'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
            'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => 'execution-resident-engineer'],
            'correlationId' => (string) Str::uuid(), 'causationId' => $commandId,
            'payload' => ['transition' => $transition, 'result' => $result, 'evidenceRefs' => []],
        ]);

        return [
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'site.meeting-minutes', 'aggregate_id' => $result['recordId'], 'scope_company_id' => $companyId,
            'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ];
    }
}
