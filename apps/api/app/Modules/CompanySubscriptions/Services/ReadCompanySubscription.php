<?php

namespace App\Modules\CompanySubscriptions\Services;

use App\Models\User;
use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionReadRepository;

final readonly class ReadCompanySubscription
{
    public function __construct(
        private CompanyBillingAccess $access,
        private CompanySubscriptionReadRepository $subscriptions,
        private CompanySubscriptionReadProjectionCache $projectionCache,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function execute(User $user): array
    {
        $account = $this->access->accountFor($user);
        if ($account === null) {
            return ['status' => 'not-found'];
        }
        $capabilities = $account->getAttribute('company_capabilities') ?? [];
        if (! is_array($capabilities)) {
            $capabilities = [];
        }
        $accountVersion = (int) $account->record_version;
        $sourceVersion = $this->subscriptions->currentAcceptedProjectionVersionForCompany($account->company_id);
        if ($sourceVersion === null) {
            return ['status' => 'not-found'];
        }
        $subscription = $this->projectionCache->get($account->id, $account->company_id, $accountVersion, $sourceVersion, $capabilities);
        if ($subscription !== null) {
            return ['status' => 'ready', 'data' => $subscription];
        }

        $subscription = $this->subscriptions->currentAcceptedForCompany($account->company_id);
        if ($subscription !== null) {
            $this->projectionCache->put($account->id, $account->company_id, $accountVersion, $sourceVersion, $capabilities, $subscription);
        }

        return $subscription === null
            ? ['status' => 'not-found']
            : ['status' => 'ready', 'data' => $subscription];
    }
}
