<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;

final readonly class ListMyTenderEvaluations
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['owner-technical-evaluator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderPrequalificationRepository $prequalification,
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

        $tenders = [];
        foreach ($this->prequalification->publishedTendersForOwner($actor->company_id) as $tender) {
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'tender.prequalification.evaluate',
                ScopedGrantScope::tender($tender['project_id'], $tender['tender_id']),
                AppointmentRequirement::None,
                now(),
                self::AUTHORIZED_ROLE_IDS,
                phase: 'Tender',
                recordState: 'published',
            ));
            if ($roles === []) {
                continue;
            }
            $tenders[] = [
                'tender_id' => $tender['tender_id'],
                'project_id' => $tender['project_id'],
                'package_number' => $tender['package_number'],
                'package_business_version' => (int) $tender['package_business_version'],
                'initial_deadline' => $tender['initial_deadline'],
                // Submissions still waiting for a decision; Home shows a task only when there are some.
                'pending_count' => count(array_filter(
                    $this->prequalification->submittedAttemptsForEvaluation($tender['tender_id']),
                    static fn (array $attempt): bool => (int) $attempt['package_business_version'] === (int) $tender['package_business_version'],
                )),
            ];
        }

        return ['status' => 'ready', 'data' => $tenders];
    }
}
