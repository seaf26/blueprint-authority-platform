<?php

namespace App\Modules\Site\Services;

use App\Models\User;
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

final readonly class ReviewSiteTeamMemberChange
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteTeamApprovalRepository $teams, private RecordSiteNotification $notifications) {}

    /** @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function execute(User $user, string $changeId, string $commandId, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $changeId, $commandId, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            $account = $currentAccount;
            $change = $this->teams->requestForUpdate($changeId);
            $contract = $change === null ? null : $this->contracts->contractForSiteForUpdate($change->contract_id);
            if ($change === null || $contract === null || ! $this->access->allows(new ScopedAccessRequest($account->id, 'site.team.change.review', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', recordState: 'Active'))) {
                return ['status' => 'inaccessible'];
            }
            $cvRef = $this->teams->siteTeamCvEvidenceRef($change->cv_file_version_id, $contract->projectId, $contract->id, $change->company_id, $change->member_id, (int) $change->team_version, (int) $change->cv_version);
            if ($cvRef === null) {
                return ['status' => 'stale'];
            }
            $fingerprint = hash('sha256', json_encode(['changeId' => $changeId, 'actor' => $account->id, 'input' => $input], JSON_THROW_ON_ERROR));
            $prior = $this->teams->reviewForCommand($commandId);
            if ($prior !== null) {
                if ($prior->reviewer_customer_account_id !== $account->id || $prior->change_request_id !== $change->id
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $result = $this->reviewResult($prior);
                if ($change->state !== $prior->decision || (int) $change->team_version !== (int) $prior->team_version
                    || (int) $change->cv_version !== (int) $prior->cv_version
                    || $this->teams->currentReview($changeId)?->id !== $prior->id) {
                    return ['status' => 'stale'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($change->state !== 'pending' || (int) $change->team_version !== $input['team_version'] || (int) $change->cv_version !== $input['cv_version']) {
                return ['status' => 'stale'];
            }
            if ($input['decision'] === 'approved' && $change->change_type === 'replacement'
                && ($change->replaces_member_id === null || $this->teams->currentTeamMemberForContract($contract->id, $contract->projectId, $contract->awardedCompanyId, $change->replaces_member_id) === null)) {
                return ['status' => 'stale'];
            }
            $current = $this->teams->currentReview($changeId);
            $version = $current === null ? 1 : (int) $current->approval_version + 1;
            $at = now();
            $id = (string) Str::uuid();
            $role = 'execution-site-engineer';
            $review = ['id' => $id, 'change_request_id' => $changeId, 'team_version' => $input['team_version'], 'cv_version' => $input['cv_version'], 'decision' => $input['decision'], 'reason' => trim($input['reason']), 'reviewer_customer_account_id' => $account->id, 'role_reference' => $role, 'approval_version' => $version, 'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'reviewed_at' => $at];
            $this->teams->createReview($review);
            if (! $this->teams->updateRequestState($changeId, $input['decision'], (int) $change->record_version + 1)) {
                return ['status' => 'stale'];
            }
            $this->teams->appendAudit(['id' => (string) Str::uuid(), 'action' => 'site.team.change.review', 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id, 'project_id' => $contract->projectId, 'record_id' => $changeId, 'metadata' => json_encode(['decision' => $input['decision'], 'memberId' => $change->member_id, 'name' => $change->name, 'role' => $change->role, 'teamVersion' => $input['team_version'], 'cvFileVersionId' => $change->cv_file_version_id, 'cvVersion' => $input['cv_version'], 'evidenceRef' => $cvRef, 'approvalId' => $id, 'approvalVersion' => $version, 'reason' => trim($input['reason'])], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);
            $eventId = (string) Str::uuid();
            $event = ['eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2, 'producer' => ['name' => 'site', 'version' => '1.0.0'], 'source' => ['recordType' => 'site.team-change', 'recordId' => $changeId, 'businessVersion' => (int) $change->team_version], 'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id, 'companyId' => $change->company_id], 'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(), 'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => $role], 'correlationId' => (string) Str::uuid(), 'causationId' => $commandId, 'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.team.change.review', 'result' => ['recordType' => 'site.team-approval', 'recordId' => $id, 'businessVersion' => $version], 'evidenceRefs' => [$cvRef]]];
            $this->teams->appendOutbox(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2, 'aggregate_type' => 'site.team-change', 'aggregate_id' => $changeId, 'scope_company_id' => $change->company_id, 'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
            $approved = $input['decision'] === 'approved';
            $noticeCode = $approved ? 'site-team-change-approved' : 'site-team-change-rejected';
            $noticeTitle = $approved ? 'The Consultant approved your proposed team member.' : 'The Consultant returned your proposed team member request.';
            $targetPath = '/dashboard/projects/'.$contract->projectId.'/contracts/'.$contract->id.'/team#site-team-change-'.$changeId;
            $this->teams->appendOutbox($this->notificationOutbox($eventId, $change->submitted_by_customer_account_id, $contract->projectId, $contract->id, $contract->businessVersion, $account->company_id, $changeId, (int) $change->team_version, $input['decision'], $noticeCode, $noticeTitle, $targetPath, $at));
            $this->notifications->record(
                $eventId,
                $change->submitted_by_customer_account_id,
                $contract->projectId,
                $contract->id,
                $approved ? 'approved' : 'returned',
                $noticeTitle,
                $targetPath,
                'site.team.change.request',
                occurredAt: $at,
                source: ['record_type' => 'site.team-change', 'record_id' => $changeId, 'business_version' => (int) $change->team_version],
                systemNoticeCode: $noticeCode,
            );

            return ['status' => 'recorded', 'result' => $this->reviewResult((object) $review)];
        }, 3);
    }

    /** @return array<string, mixed> */
    private function reviewResult(object $row): array
    {
        return ['approval_id' => $row->id, 'change_id' => $row->change_request_id, 'team_version' => (int) $row->team_version, 'cv_version' => (int) $row->cv_version, 'approval_version' => (int) $row->approval_version, 'decision' => $row->decision];
    }

    /** @return array<string, mixed> */
    private function notificationOutbox(string $sourceEventKey, string $recipientId, string $projectId, string $contractId, int $contractVersion, string $companyId, string $changeId, int $teamVersion, string $decision, string $code, string $title, string $targetPath, Carbon $at): array
    {
        $category = $decision === 'approved' ? 'approved' : 'returned';
        $notificationEventId = (string) Str::uuid();
        $payload = ['in_app_notification' => [
                'source_event_key' => $sourceEventKey,
                'recipient_account_id' => $recipientId,
                'project_id' => $projectId,
                'contract_id' => $contractId,
                'contract_business_version' => $contractVersion,
                'source' => ['record_type' => 'site.team-change', 'record_id' => $changeId, 'business_version' => $teamVersion],
                'category' => $category,
                'title' => $title,
                'system_notice_code' => $code,
                'target_path' => $targetPath,
                'required_permission_id' => 'site.team.change.request',
                'requires_execution_appointment' => false,
                'discipline' => null,
                'record_state' => 'Active',
                'recipient_role' => 'contractor-site-manager',
            ]];

        return [
            'id' => (string) Str::uuid(),
            'event_id' => $notificationEventId,
            'event_type' => 'communications.in-app.requested',
            'schema_version' => 1,
            'aggregate_type' => 'site.team-change',
            'aggregate_id' => $changeId,
            'scope_company_id' => $companyId,
            'scope_project_id' => $projectId,
            'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ];
    }
}
