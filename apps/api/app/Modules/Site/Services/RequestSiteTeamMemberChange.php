<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class RequestSiteTeamMemberChange
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteTeamApprovalRepository $teams) {}

    /** @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function execute(User $user, string $contractId, string $commandId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $contractId, $commandId, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            $account = $currentAccount;
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            if ($contract === null || $contract->awardedCompanyId !== $account->company_id || ! $this->authorized($account->id, $contract, 'site.team.change.request', AppointmentRequirement::None, ['contractor-site-manager'])) {
                return ['status' => 'inaccessible'];
            }
            $cvRef = $this->teams->siteTeamCvEvidenceRef($input['cv_file_version_id'], $contract->projectId, $contract->id, $account->company_id, $input['member_id'], $input['team_version'], $input['cv_version']);
            if ($cvRef === null) {
                return ['status' => 'evidence-invalid'];
            }
            $fingerprint = hash('sha256', json_encode(['contractId' => $contractId, 'actor' => $account->id, 'input' => $input], JSON_THROW_ON_ERROR));
            $prior = $this->teams->requestForCommand($commandId);
            if ($prior !== null) {
                if ($prior->contract_id !== $contract->id || $prior->project_id !== $contract->projectId
                    || $prior->company_id !== $account->company_id || $prior->member_id !== $input['member_id']
                    || $prior->cv_file_version_id !== $input['cv_file_version_id']
                    || (int) $prior->team_version !== $input['team_version'] || (int) $prior->cv_version !== $input['cv_version']
                    || $prior->command_id !== $commandId || $prior->name !== trim($input['name'])
                    || $prior->role !== trim($input['role']) || $prior->change_type !== $input['change_type']
                    || $prior->replaces_member_id !== $input['replaces_member_id']
                    || $prior->reason !== trim($input['reason'])
                    || ! in_array($prior->state, ['pending', 'approved', 'rejected'], true)) {
                    return ['status' => 'source-changed'];
                }

                return $prior->submitted_by_customer_account_id === $account->id
                    && hash_equals($prior->command_fingerprint, $fingerprint)
                        ? ['status' => 'replayed', 'result' => $this->requestResult($prior)]
                        : ['status' => 'retry-conflict'];
            }
            if (($input['change_type'] === 'addition' && $input['replaces_member_id'] !== null) || ($input['change_type'] === 'replacement' && ($input['replaces_member_id'] === null || $input['replaces_member_id'] === $input['member_id']))) {
                return ['status' => 'invalid'];
            }
            if ($input['change_type'] === 'addition'
                && $this->teams->currentTeamMemberForContract($contractId, $contract->projectId, $contract->awardedCompanyId, $input['member_id']) !== null) {
                return ['status' => 'member-already-current'];
            }
            if ($input['change_type'] === 'replacement') {
                $currentMember = $this->teams->currentTeamMemberForContract($contractId, $contract->projectId, $contract->awardedCompanyId, $input['replaces_member_id']);
                if ($currentMember === null) {
                    return ['status' => 'member-not-current'];
                }
                if ($this->teams->hasPendingReplacementForMember($contractId, $input['replaces_member_id'])) {
                    return ['status' => 'replacement-pending'];
                }
            }
            $at = now();
            $id = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $row = ['id' => $id, 'contract_id' => $contractId, 'project_id' => $contract->projectId, 'company_id' => $account->company_id, 'member_id' => $input['member_id'], 'team_version' => $input['team_version'], 'name' => trim($input['name']), 'role' => trim($input['role']), 'cv_file_version_id' => $input['cv_file_version_id'], 'cv_version' => $input['cv_version'], 'change_type' => $input['change_type'], 'replaces_member_id' => $input['replaces_member_id'], 'reason' => trim($input['reason']), 'submitted_by_customer_account_id' => $account->id, 'state' => 'pending', 'record_version' => 1, 'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'created_at' => $at, 'updated_at' => $at];
            $this->teams->createRequest($row);
            $this->auditAndEvent($id, 'site.team.change.request', $account->id, $account->company_id, $contract, $at, $eventId, $commandId, 'contractor-site-manager', ['changeId' => $id, 'memberId' => $input['member_id'], 'name' => trim($input['name']), 'role' => trim($input['role']), 'teamVersion' => $input['team_version'], 'cvFileVersionId' => $input['cv_file_version_id'], 'cvVersion' => $input['cv_version'], 'evidenceRef' => $cvRef]);

            return ['status' => 'created', 'result' => $this->requestResult((object) $row)];
        }, 3);
    }

    /** @param list<string> $roles */
    private function authorized(string $accountId, SiteContractSnapshot $contract, string $permission, AppointmentRequirement $appointment, array $roles): bool
    {
        return $this->access->allows(new ScopedAccessRequest($accountId, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), $appointment, now(), $roles, phase: 'Execution', recordState: 'Active'));
    }

    /** @param array<string, mixed> $payload */
    private function auditAndEvent(string $recordId, string $action, string $actorId, string $companyId, SiteContractSnapshot $contract, Carbon $at, string $eventId, string $commandId, string $role, array $payload): void
    {
        $this->teams->appendAudit(['id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $actorId, 'company_id' => $companyId, 'project_id' => $contract->projectId, 'record_id' => $recordId, 'metadata' => json_encode($payload, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '1.0.0'], 'source' => ['recordType' => 'site.team-change', 'recordId' => $recordId, 'businessVersion' => 1], 'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id, 'companyId' => $companyId], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => $role], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => $action, 'result' => ['recordType' => 'site.team-change', 'recordId' => $recordId, 'businessVersion' => 1], 'evidenceRefs' => []]];
        $event['payload']['evidenceRefs'] = isset($payload['evidenceRef']) ? [$payload['evidenceRef']] : [];
        $this->teams->appendOutbox(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.team-change', 'aggregate_id' => $recordId, 'scope_company_id' => $companyId, 'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
    }

    /** @return array<string, mixed> */
    private function requestResult(object $row): array
    {
        return ['change_id' => $row->id, 'contract_id' => $row->contract_id, 'member_id' => $row->member_id, 'team_version' => (int) $row->team_version, 'name' => $row->name, 'role' => $row->role, 'cv_file_version_id' => $row->cv_file_version_id, 'cv_version' => (int) $row->cv_version, 'change_type' => $row->change_type, 'state' => $row->state];
    }
}
