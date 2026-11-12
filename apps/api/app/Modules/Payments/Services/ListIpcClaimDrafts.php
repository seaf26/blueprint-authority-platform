<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcClaimDraftRepository;

final readonly class ListIpcClaimDrafts
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcClaimDraftRepository $drafts,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }
        $current = $this->authority->customerAccountFor($user);
        if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
            return ['status' => 'denied'];
        }

        $contract = $this->contracts->contractForSite($contractId);
        if (! $this->available($contract) || $contract->awardedCompanyId !== $current->company_id) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->access->allows(new ScopedAccessRequest(
            $current->id,
            'payments.ipc.submit',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::ROLES,
            phase: 'Execution',
            recordState: 'submitted',
        ))) {
            return ['status' => 'denied'];
        }
        if ($this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'source-changed'];
        }

        $items = [];
        foreach ($this->drafts->draftsForAccountAndContract($current->id, $contract->id) as $draft) {
            if ($draft->project_id !== $contract->projectId || $draft->contractor_company_id !== $current->company_id
                || (int) $draft->contract_business_version !== $contract->businessVersion) {
                continue;
            }
            $items[] = [
                'draftId' => $draft->draft_id,
                'workItemId' => $draft->contract_work_item_id,
                'businessVersion' => (int) $draft->business_version,
                'state' => $draft->state,
                'lines' => $draft->state === 'active' ? json_decode($draft->lines, true, 512, JSON_THROW_ON_ERROR) : [],
                'recordedAt' => $draft->recorded_at,
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
