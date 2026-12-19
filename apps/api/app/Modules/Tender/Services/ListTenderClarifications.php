<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Events\TenderClarificationActivity;
use App\Modules\Tender\Repositories\Contracts\TenderClarificationRepository;
use Illuminate\Support\Str;

final readonly class ListTenderClarifications
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private TenderClarificationRepository $clarifications, private ContractorTenderRoles $contractorRoles) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = $this->clarifications->packageForRead($tenderId);
        if ($actor === null || $package === null || $package['state'] !== 'published') {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
        if (in_array('Contractor', $actor->company->company_types, true) && $this->contractorRoles->roles($actor->id, $actor->company_id, 'tender.clarification.submit', $package['project_id'], $tenderId) !== []) {
            return ['status' => 'ready', 'data' => ['viewer_role' => 'requester', 'clarifications' => $this->clarifications->listForTender($tenderId, $actor->id)]];
        }
        if (in_array('Consultant', $actor->company->company_types, true) && $this->allows($actor->id, 'tender.clarification.answer', $scope, AppointmentRequirement::Design, ['design-project-director'])) {
            return ['status' => 'ready', 'data' => ['viewer_role' => 'project-director', 'clarifications' => $this->clarifications->listForTender($tenderId)]];
        }

        return ['status' => 'inaccessible'];
    }

    /**
     * Who may listen to a tender's instant question updates (owner request 19 Dec 2026): a bidder account only to its own
     * channel, and the project director only to the answerers' channel. The same rule as reading the questions.
     */
    public function canListen(User $user, string $tenderId, string $audience): bool
    {
        if (! Str::isUuid($tenderId)) {
            return false;
        }
        $result = $this->execute($user, $tenderId);
        if ($result['status'] !== 'ready') {
            return false;
        }

        return $result['data']['viewer_role'] === 'requester'
            ? $audience === $this->authority->customerAccountFor($user)?->id
            : $audience === TenderClarificationActivity::ANSWERERS;
    }

    /** @param list<string> $roles */
    private function allows(string $accountId, string $permission, ScopedGrantScope $scope, AppointmentRequirement $appointment, array $roles): bool
    {
        return $this->access->allows(new ScopedAccessRequest($accountId, $permission, $scope, $appointment, now(), $roles, phase: 'Tender', recordState: 'published'));
    }
}
