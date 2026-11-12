<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;

/** Lists the current awarded Contractor account's requests that still pass scoped detail authorization. */
final readonly class ListMySiteInspectionRequests
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
        private ReadScopedSiteInspection $scopedRead,
        private SiteInspectionCoordinationInstructionProjection $coordinationInstructions,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $account->company_id !== $contract->awardedCompanyId
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        $decisions = $this->inspections->coordinationDecisionsForProject($contract->projectId);
        foreach ($this->inspections->submittedByAccountForContract($contract->projectId, $contract->id, $account->id) as $row) {
            $read = $this->scopedRead->read($user, $contract->projectId, $contract->id, $row->id);
            if ($read['status'] === 'ready' && isset($read['data'])) {
                $data = $read['data'];
                $data['coordinationInstructions'] = $this->coordinationInstructions->forRequest(
                    $decisions,
                    $row->id,
                    $contract->id,
                    $account->company_id,
                );
                $items[] = $data;
            }
        }

        return ['status' => 'ready', 'items' => $items];
    }
}
