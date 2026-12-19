<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;

final readonly class ListMyTenderRegistrations
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['contractor-contracts-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderPrequalificationRepository $prequalification,
    ) {}

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function execute(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        $items = [];
        foreach ($this->prequalification->registeredTendersForCompany($actor->company_id) as $registration) {
            $registers = $this->currentlyAuthorized($user, $actor->id, $actor->company_id, $registration['tender_id'], $registration['project_id']);
            // Owner 19 Dec 2026: the bid team (estimator) lists the tender too, so the bid page can be reached from the menu.
            $bidTeamOnly = ! $registers && $this->currentlyAuthorized($user, $actor->id, $actor->company_id,
                $registration['tender_id'], $registration['project_id'], 'tender.documents.read', ['contractor-estimator']);
            if (! $registers && ! $bidTeamOnly) {
                continue;
            }
            $items[] = [
                'bid_team_only' => $bidTeamOnly,
                'tender_id' => $registration['tender_id'],
                'project_id' => $registration['project_id'],
                'registration_id' => $registration['registration_id'],
                'package_number' => $registration['package_number'],
                'initial_deadline' => $registration['initial_deadline'],
                'package_business_version' => (int) $registration['package_business_version'],
                'registration_record_version' => (int) $registration['registration_record_version'],
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /** @param list<string> $roleIds */
    private function currentlyAuthorized(User $user, string $accountId, string $companyId, string $tenderId, string $projectId,
        string $permission = 'tender.register', array $roleIds = self::AUTHORIZED_ROLE_IDS): bool
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || $actor->id !== $accountId || $actor->company_id !== $companyId
            || ! in_array('Contractor', $actor->company->company_types, true)) {
            return false;
        }

        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            $permission,
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            $roleIds,
            phase: 'Tender',
            recordState: 'published',
        )) !== [];
    }
}
