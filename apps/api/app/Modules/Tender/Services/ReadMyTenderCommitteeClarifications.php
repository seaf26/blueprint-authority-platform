<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;

final readonly class ReadMyTenderCommitteeClarifications
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderBidderClarificationRepository $clarifications,
    ) {}

    /** @return array{status:string,records?:list<array<string,mixed>>} */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        $package = $this->clarifications->packageForRead($tenderId);
        if ($package === null || $package['state'] !== 'published') {
            return ['status' => 'inaccessible'];
        }

        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.clarification.submit',
            ScopedGrantScope::tender($package['project_id'], $tenderId),
            AppointmentRequirement::None,
            now(),
            ['contractor-estimator'],
            phase: 'Tender',
            recordState: 'published',
        ));
        if ($roles === []) {
            return ['status' => 'denied'];
        }

        return [
            'status' => 'ready',
            'records' => $this->clarifications->requestsForBidder($tenderId, $actor->company_id),
        ];
    }
}
