<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;
use Illuminate\Support\Facades\DB;

final readonly class ReadTenderCommitteeClarificationHistory
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private TenderBidderClarificationRepository $clarifications) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $package = $this->clarifications->packageForRead($tenderId);
        if ($package === null || $package['state'] !== 'published') {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
        $procurement = $package['owner_company_id'] === $actor->company_id
            && $this->access->authorizedRoleIds(new ScopedAccessRequest($actor->id, 'tender.clarification.request', $scope, AppointmentRequirement::None, now(), ['owner-procurement-manager'], phase: 'Tender', recordState: 'published')) !== [];
        $configuration = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->where('package_business_version', $package['business_version'])->orderByDesc('business_version')->first();
        $committee = $configuration !== null
            && DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists()
            && $this->access->authorizedRoleIds(new ScopedAccessRequest($actor->id, 'tender.evaluation.score', $scope, AppointmentRequirement::None, now(), ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'], phase: 'Tender', recordState: 'published')) !== [];
        if (! $procurement && ! $committee) {
            return ['status' => 'denied'];
        }

        return ['status' => 'ready', 'records' => $this->clarifications->requestsForTenderCommittee($tenderId)];
    }
}
