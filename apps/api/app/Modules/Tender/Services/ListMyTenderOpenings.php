<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;

final readonly class ListMyTenderOpenings
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderPrequalificationRepository $tenders,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null
            || (! in_array('Owner', $actor->company->company_types, true)
                && ! in_array('Client', $actor->company->company_types, true))) {
            return ['status' => 'denied'];
        }

        $items = [];
        foreach ($this->tenders->publishedTendersForOwner($actor->company_id) as $tender) {
            $scope = ScopedGrantScope::tender($tender['project_id'], $tender['tender_id']);
            $role = null;
            if ($this->authorized($actor->id, 'tender.opening.configure', $scope, ['owner-procurement-manager'])) {
                $role = 'owner-procurement-manager';
            } elseif ($this->authorized($actor->id, 'tender.opening.attend', $scope, ['owner-tender-committee-chair'])) {
                $role = 'owner-tender-committee-chair';
            } elseif ($this->authorized($actor->id, 'tender.opening.attend', $scope, ['owner-tender-committee-member'])) {
                $role = 'owner-tender-committee-member';
            }
            if ($role === null) {
                continue;
            }
            $items[] = [
                'tender_id' => $tender['tender_id'],
                'project_id' => $tender['project_id'],
                'package_number' => $tender['package_number'],
                'opening_at' => $tender['opening_at'],
                'viewer_role' => $role,
                'can_read_status' => $role === 'owner-procurement-manager'
                    && $this->authorized($actor->id, 'tender.status.read', $scope, ['owner-procurement-manager']),
            ];
        }

        return ['status' => 'ready', 'data' => $items];
    }

    /** @param list<string> $roles */
    private function authorized(string $accountId, string $permission, ScopedGrantScope $scope, array $roles): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            $permission,
            $scope,
            AppointmentRequirement::None,
            now(),
            $roles,
            phase: 'Tender',
            recordState: 'published',
        ));
    }
}
