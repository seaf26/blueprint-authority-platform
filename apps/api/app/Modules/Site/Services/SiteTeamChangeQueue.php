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

final readonly class SiteTeamChangeQueue
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteTeamApprovalRepository $teams,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,current_team:list<array<string,mixed>>,can_request:bool,can_review:bool} */
    public function list(User $user, string $contractId): array
    {
        $contract = $this->contracts->contractForSite($contractId);
        $actor = $this->authority->customerAccountFor($user);
        if ($contract === null || $actor === null || $contract->state !== 'Active') {
            return ['status' => 'inaccessible', 'items' => [], 'current_team' => [], 'can_request' => false, 'can_review' => false];
        }

        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        $contractor = $contract->awardedCompanyId === $actor->company_id && $this->access->allows(
            new ScopedAccessRequest($actor->id, 'site.team.change.request', $scope, AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', recordState: 'Active'),
        );
        $reviewer = $this->access->allows(
            new ScopedAccessRequest($actor->id, 'site.team.change.review', $scope, AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', recordState: 'Active'),
        );
        if (! $contractor && ! $reviewer) {
            return ['status' => 'inaccessible', 'items' => [], 'current_team' => [], 'can_request' => false, 'can_review' => false];
        }

        $items = [];
        foreach ($this->teams->requestsForContract($contractId) as $row) {
            if ($row->company_id !== $contract->awardedCompanyId || $row->project_id !== $contract->projectId) {
                continue;
            }
            $items[] = [
                'id' => $row->id,
                'member_id' => $row->member_id,
                'team_version' => (int) $row->team_version,
                'name' => $row->name,
                'role' => $row->role,
                'cv_file_version_id' => $row->cv_file_version_id,
                'cv_version' => (int) $row->cv_version,
                'change_type' => $row->change_type,
                'replaces_member_id' => $row->replaces_member_id,
                'reason' => $row->reason,
                'state' => $row->state,
                'created_at' => $row->created_at,
                'approval_id' => $row->approval_id,
                'approval_version' => $row->approval_version === null ? null : (int) $row->approval_version,
                'decision' => $row->decision,
                'review_reason' => $row->review_reason,
                'reviewed_at' => $row->reviewed_at,
            ];
        }

        return [
            'status' => 'ready',
            'items' => $items,
            'current_team' => $this->teams->currentTeamForContract($contractId, $contract->projectId, $contract->awardedCompanyId),
            'can_request' => $contractor,
            'can_review' => $reviewer,
        ];
    }
}
