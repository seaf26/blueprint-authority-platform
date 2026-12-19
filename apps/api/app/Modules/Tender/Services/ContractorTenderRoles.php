<?php

namespace App\Modules\Tender\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use Illuminate\Support\Facades\DB;

/**
 * Owner request 19 Dec 2026: on a tender their company registered for, the contractor's director, company admin
 * and contracts manager may read the issued documents and ask questions, like the estimator.
 */
final readonly class ContractorTenderRoles
{
    public function __construct(private ScopedAccessPolicy $access, private ScopedAccessGrantService $grants) {}

    /** @return list<string> */
    public function roles(string $accountId, string $companyId, string $permission, string $projectId, string $tenderId): array
    {
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId, $permission, ScopedGrantScope::tender($projectId, $tenderId), AppointmentRequirement::None, now(),
            ['contractor-estimator', 'contractor-contracts-manager'], phase: 'Tender', recordState: 'published',
        ));
        if ($roles !== []) {
            return $roles;
        }
        $registered = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
            ->where('project_id', $projectId)->where('company_id', $companyId)->where('state', 'registered')->exists();

        return $registered && $this->grants->tenderSelfRegistrationUntil($accountId) !== null
            ? ['contractor-contracts-manager']
            : [];
    }
}
