<?php

namespace App\Modules\CompanySubscriptions\Services;

use App\Models\User;
use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionReadRepository;

final readonly class ReadCompanySubscription
{
    public function __construct(
        private CompanyBillingAccess $access,
        private CompanySubscriptionReadRepository $subscriptions,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function execute(User $user): array
    {
        $account = $this->access->accountFor($user);
        if ($account === null) {
            return ['status' => 'not-found'];
        }
        $subscription = $this->subscriptions->currentAcceptedForCompany($account->company_id);

        return $subscription === null
            ? ['status' => 'not-found']
            : ['status' => 'ready', 'data' => $subscription];
    }
}
