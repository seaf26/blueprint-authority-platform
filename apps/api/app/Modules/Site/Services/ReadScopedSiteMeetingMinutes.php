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
use App\Modules\Site\Repositories\Contracts\SiteMeetingMinutesRepository;
use Illuminate\Support\Carbon;

/** Returns only a current, contract-scoped meeting-minutes projection. */
final readonly class ReadScopedSiteMeetingMinutes
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteMeetingMinutesRepository $minutes,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $minutesId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }
        $minutes = $this->minutes->minutes($minutesId);
        if ($minutes === null) {
            return ['status' => 'inaccessible'];
        }
        $contract = $this->contracts->contractForSite($minutes->contract_id);
        if (! $this->availableContract($contract) || $contract->projectId !== $minutes->project_id
            || (int) $minutes->contract_business_version !== $contract->businessVersion
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id, 'site.meeting.read', ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None, now(), phase: 'Execution',
            ))) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'data' => $this->projection($minutes, $this->minutes->actionsForMinutes($minutesId))];
    }

    private function availableContract(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    /** @param list<object> $actions
     * @return array<string,mixed>
     */
    private function projection(object $minutes, array $actions): array
    {
        return [
            'ref' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutes->id, 'businessVersion' => (int) $minutes->business_version],
            'contractId' => $minutes->contract_id, 'meetingType' => $minutes->meeting_type, 'meetingDate' => $minutes->meeting_date,
            'attendeeAccountIds' => $minutes->attendee_account_ids, 'agenda' => $minutes->agenda, 'decisions' => $minutes->decisions,
            'actions' => array_map(static fn (object $action): array => [
                'ref' => ['recordType' => 'site-meeting-action', 'recordId' => $action->id, 'businessVersion' => (int) $action->business_version],
                'title' => $action->title, 'ownerAccountId' => $action->owner_customer_account_id,
                'dueDate' => $action->due_date, 'state' => $action->state,
                'completionEvidenceFileVersionIds' => $action->completion_evidence_file_version_ids,
                'completedAt' => $action->completed_at,
            ], $actions),
            'issuedFileVersionIds' => $minutes->issued_file_version_ids,
            'requiredSignatureAccountIds' => $minutes->required_signature_account_ids,
            'issuedByAccountId' => $minutes->issued_by_customer_account_id, 'issuedAt' => Carbon::parse($minutes->issued_at)->toISOString(),
            'supersedesMinutesRef' => $minutes->supersedes_minutes_id === null ? null : [
                'recordType' => 'site-meeting-minutes', 'recordId' => $minutes->supersedes_minutes_id,
                'businessVersion' => (int) $minutes->supersedes_business_version,
            ],
        ];
    }
}
