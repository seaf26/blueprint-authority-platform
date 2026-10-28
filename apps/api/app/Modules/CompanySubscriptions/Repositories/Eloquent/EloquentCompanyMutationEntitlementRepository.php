<?php

namespace App\Modules\CompanySubscriptions\Repositories\Eloquent;

use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanyMutationEntitlementRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentCompanyMutationEntitlementRepository implements CompanyMutationEntitlementRepository
{
    public function currentAcceptedPeriodForCompany(string $companyId): ?array
    {
        $subscription = DB::table('company_subscriptions as subscription')
            ->join('company_subscription_acceptances as acceptance', static function ($join): void {
                $join->on('acceptance.company_subscription_id', '=', 'subscription.id')
                    ->on('acceptance.platform_plan_version_id', '=', 'subscription.current_plan_version_id');
            })
            ->where('subscription.company_id', $companyId)
            ->orderByDesc('subscription.created_at')
            ->first([
                'subscription.id as subscription_id',
                'subscription.current_plan_version_id as plan_version_id',
                'subscription.state as subscription_state',
            ]);

        if ($subscription === null) {
            return null;
        }

        $period = DB::table('company_subscription_periods')
            ->where('company_subscription_id', $subscription->subscription_id)
            ->where('platform_plan_version_id', $subscription->plan_version_id)
            ->where('state', 'verified')
            ->orderByDesc('starts_at')
            ->orderByDesc('created_at')
            ->first(['state', 'starts_at', 'ends_at']);

        return [
            'subscription_state' => (string) $subscription->subscription_state,
            'plan_version_id' => (string) $subscription->plan_version_id,
            'period_state' => $period === null ? null : (string) $period->state,
            'starts_at' => $period === null ? null : (string) $period->starts_at,
            'ends_at' => $period === null ? null : (string) $period->ends_at,
        ];
    }
}
