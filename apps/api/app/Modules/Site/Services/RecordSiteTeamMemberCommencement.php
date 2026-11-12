<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteTeamApprovalRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class RecordSiteTeamMemberCommencement
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteTeamApprovalRepository $teams) {}

    /** @param array{member_id: string, team_version: int, approval_id: string, approval_version: int} $input
     * @return array<string, mixed>
     */
    public function execute(User $user, string $contractId, string $memberId, string $commandId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(fn (): array => $this->recordCommencement($user, $account, $contractId, $memberId, $commandId, $input), 3);
    }

    /** @param array{member_id: string, team_version: int, approval_id: string, approval_version: int} $input
     * @return array<string, mixed>
     */
    private function recordCommencement(User $user, CustomerAccount $expectedAccount, string $contractId, string $memberId, string $commandId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || $account->id !== $expectedAccount->id || $account->company_id !== $expectedAccount->company_id) {
            return ['status' => 'inaccessible'];
        }

        $contract = $this->contracts->contractForSiteForUpdate($contractId);
        if ($contract === null || $contract->awardedCompanyId !== $account->company_id || ! $this->access->allows(new ScopedAccessRequest($account->id, 'site.team.member.commence', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', recordState: 'Active'))) {
            return ['status' => 'inaccessible'];
        }
        $fingerprint = hash('sha256', json_encode(['contractId' => $contractId, 'memberId' => $memberId, 'actor' => $account->id, 'input' => $input], JSON_THROW_ON_ERROR));
        $prior = $this->teams->commencementForCommand($commandId);
        if ($prior !== null) {
            $matchesImmutableResult = $prior->contract_id === $contractId
                && $prior->member_id === $memberId
                && (int) $prior->team_version === $input['team_version']
                && $prior->approval_id === $input['approval_id']
                && (int) $prior->approval_version === $input['approval_version'];

            return $prior->recorded_by_customer_account_id === $account->id
                && $matchesImmutableResult
                && hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'result' => ['commencement_id' => $prior->id, 'approval_id' => $prior->approval_id, 'team_version' => (int) $prior->team_version]]
                    : ['status' => 'retry-conflict'];
        }
        $change = $this->teams->currentChangeForMember($contractId, $memberId, $input['team_version']);
        $approval = $change === null ? null : $this->teams->currentReview($change->id);
        if ($change === null || $change->state !== 'approved' || $approval === null || $approval->decision !== 'approved' || $approval->id !== $input['approval_id'] || (int) $approval->approval_version !== $input['approval_version'] || (int) $approval->team_version !== $input['team_version'] || (int) $approval->cv_version !== (int) $change->cv_version) {
            $this->teams->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.team.member.commence.denied', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $memberId, 'metadata' => json_encode(['teamVersion' => $input['team_version'], 'approvalId' => $input['approval_id'], 'approvalVersion' => $input['approval_version'], 'reason' => 'current-consultant-approval-required'], JSON_THROW_ON_ERROR), 'occurred_at' => now(), 'created_at' => now()]);

            return ['status' => 'approval-required'];
        }
        $at = now();
        $id = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $this->teams->createCommencement(['id' => $id, 'contract_id' => $contractId, 'member_id' => $memberId, 'team_version' => $input['team_version'], 'approval_id' => $approval->id, 'approval_version' => $input['approval_version'], 'recorded_by_customer_account_id' => $account->id, 'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'commenced_at' => $at]);
        $this->teams->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.team.member.commence', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $memberId, 'metadata' => json_encode(['teamVersion' => $input['team_version'], 'approvalId' => $approval->id, 'approvalVersion' => $input['approval_version']], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
        $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '1.0.0'], 'source' => ['recordType' => 'site.team-member-commencement', 'recordId' => $id, 'businessVersion' => (int) $input['team_version']], 'scope' => ['projectId' => $contract->projectId, 'contractId' => $contractId, 'companyId' => $account->company_id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'contractor-site-manager'], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.team.member.commence', 'result' => ['recordType' => 'site.team-member-commencement', 'recordId' => $id, 'businessVersion' => (int) $input['team_version']], 'evidenceRefs' => []]];
        $this->teams->appendOutbox(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.team-member-commencement', 'aggregate_id' => $id, 'scope_company_id' => $account->company_id, 'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);

        return ['status' => 'commenced', 'result' => ['commencement_id' => $id, 'approval_id' => $approval->id, 'team_version' => (int) $input['team_version']]];
    }
}
