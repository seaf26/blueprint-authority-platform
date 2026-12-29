<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;

/**
 * Tells people about a payment step inside the same save as the step (spec 374): a step that fails tells nobody, and a
 * repeated request never gets this far. The step's own audit row is what the notice points at. The resolver of the
 * source decides, for each person asked about here, whether they get a notice and which one.
 */
final readonly class PaymentStepNotices
{
    public function __construct(
        private ProjectNotifications $notifications,
        private ScopedAccessPolicy $access,
    ) {}

    /**
     * @param  list<string>  $permissions  whoever holds one of these on the contract may be next
     * @param  list<string|null>  $people  people who took part earlier
     */
    public function send(string $sourceType, string $stepId, SiteContractSnapshot $contract, string $actorId, array $permissions, array $people = []): void
    {
        foreach ($permissions as $permission) {
            $people = [...$people, ...$this->access->candidateCustomerAccountIdsForContractAcrossCompanies($contract->projectId, $contract->id, $permission, now())];
        }
        foreach (array_unique(array_filter($people)) as $person) {
            if ($person !== $actorId) {
                $this->notifications->recordIfCurrent($stepId, $contract->projectId, $person, $sourceType, $stepId, 1);
            }
        }
    }
}
