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

/** Lists only safe immutable meeting summaries within one current Contract scope. */
final readonly class ListScopedSiteMeetingMinutes
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteMeetingMinutesRepository $minutes,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->availableContract($contract)
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.meeting.read',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution,
                now(),
                phase: 'Execution',
            ))) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $openActionsByMinutes = [];
        foreach ($this->minutes->openActionSummariesForContract($contract->id, $contract->businessVersion) as $action) {
            $openActionsByMinutes[$action->meeting_minutes_id][] = [
                'ref' => ['recordType' => 'site-meeting-action', 'recordId' => $action->id, 'businessVersion' => (int) $action->business_version],
                'title' => $action->title,
                'ownerAccountId' => $action->owner_customer_account_id,
                'dueDate' => $action->due_date,
                'state' => 'open',
            ];
        }

        $items = [];
        foreach ($this->minutes->summariesForContract($contract->id) as $minutes) {
            if ((int) $minutes->contract_business_version !== $contract->businessVersion) {
                continue;
            }
            $items[] = [
                'ref' => ['recordType' => 'site-meeting-minutes', 'recordId' => $minutes->id, 'businessVersion' => (int) $minutes->business_version],
                'contractId' => $minutes->contract_id,
                'meetingType' => $minutes->meeting_type,
                'meetingDate' => $minutes->meeting_date,
                'issuedAt' => Carbon::parse($minutes->issued_at)->toISOString(),
                'openActions' => $openActionsByMinutes[$minutes->id] ?? [],
                'supersedesMinutesRef' => $minutes->supersedes_minutes_id === null ? null : [
                    'recordType' => 'site-meeting-minutes',
                    'recordId' => $minutes->supersedes_minutes_id,
                    'businessVersion' => (int) $minutes->supersedes_business_version,
                ],
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    private function availableContract(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
