<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

/** Lists exact current Design revisions a current Contractor engineer may use for a proposed Site drawing. */
final readonly class SiteContractorDrawingOptions
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $account->company_id !== $contract->awardedCompanyId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach ($this->designRevisions->currentApprovedForProject($contract->projectId) as $revision) {
            if (! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.drawing.submit',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                ['contractor-site-engineer'],
                phase: 'Execution',
                discipline: $revision->discipline,
                recordState: 'draft',
            ))) {
                continue;
            }
            $items[] = [
                'discipline' => $revision->discipline,
                'designRevisionRef' => ['recordType' => 'design-drawing-revision', 'recordId' => $revision->revisionId, 'businessVersion' => $revision->businessVersion],
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }
}
