<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

final readonly class ListMyTenderTechnicalReviews
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
    ) {}

    /** @return array{status:string,data?:list<array<string,mixed>>} */
    public function execute(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        $companyTypes = $actor->company->company_types;
        $roleIds = [];
        if (in_array('Owner', $companyTypes, true) || in_array('Client', $companyTypes, true)) {
            $roleIds = ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member'];
        }
        if (in_array('Consultant', $companyTypes, true)) {
            $roleIds[] = 'design-project-director';
        }
        if ($roleIds === []) {
            return ['status' => 'denied'];
        }

        $query = DB::table('tender_packages as package')
            ->join('tender_evaluation_configurations as configuration', function ($join): void {
                $join->on('configuration.tender_package_id', '=', 'package.id')
                    ->on('configuration.package_business_version', '=', 'package.business_version');
            })
            ->join('tender_evaluation_committee_members as member', 'member.configuration_id', '=', 'configuration.id')
            ->join('tender_prequalification_configurations as prequalification', 'prequalification.tender_package_id', '=', 'package.id')
            ->where('package.state', 'published')
            ->where('member.customer_account_id', $actor->id);
        if (! in_array('Consultant', $companyTypes, true)) {
            $query->where('package.owner_company_id', $actor->company_id);
        }
        $packages = $query
            ->orderBy('package.package_number')
            ->get([
                'package.id as tender_id',
                'package.project_id',
                'package.package_number',
                'package.business_version as package_business_version',
                'prequalification.initial_deadline',
            ]);

        $tenders = [];
        foreach ($packages as $package) {
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'tender.evaluation.score',
                ScopedGrantScope::tender($package->project_id, $package->tender_id),
                AppointmentRequirement::None,
                now(),
                $roleIds,
                phase: 'Tender',
                recordState: 'published',
            ));
            if ($roles === []) {
                continue;
            }

            $tenders[] = [
                'tender_id' => $package->tender_id,
                'package_number' => $package->package_number,
                'package_business_version' => (int) $package->package_business_version,
                'initial_deadline' => $package->initial_deadline,
            ];
        }

        return ['status' => 'ready', 'data' => $tenders];
    }
}
