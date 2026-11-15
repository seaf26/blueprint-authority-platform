<?php

namespace App\Modules\CompanySubscriptions\Repositories\Eloquent;

use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionReadRepository;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use JsonException;

final readonly class EloquentCompanySubscriptionReadRepository implements CompanySubscriptionReadRepository
{
    public function currentAcceptedProjectionVersionForCompany(string $companyId): ?string
    {
        $at = now();
        $subscription = DB::table('company_subscriptions as subscription')
            ->join('company_subscription_acceptances as acceptance', static function ($join): void {
                $join->on('acceptance.company_subscription_id', '=', 'subscription.id')
                    ->on('acceptance.platform_plan_version_id', '=', 'subscription.current_plan_version_id');
            })
            ->where('subscription.company_id', $companyId)
            ->orderByDesc('subscription.created_at')
            ->select([
                'subscription.id',
                'subscription.record_version',
                'subscription.current_plan_version_id',
            ])
            ->selectSub(
                DB::table('company_subscription_periods as current_period')
                    ->select('current_period.id')
                    ->whereColumn('current_period.company_subscription_id', 'subscription.id')
                    ->whereColumn('current_period.platform_plan_version_id', 'subscription.current_plan_version_id')
                    ->whereIn('current_period.state', ['pending', 'verified'])
                    ->where('current_period.starts_at', '<=', $at)
                    ->where('current_period.ends_at', '>', $at)
                    ->orderByDesc('current_period.starts_at')
                    ->limit(1),
                'current_period_id',
            )
            ->first();

        return $subscription === null
            ? null
            : implode(':', [
                $subscription->id,
                (string) $subscription->record_version,
                $subscription->current_plan_version_id,
                $subscription->current_period_id ?? 'no-current-period',
            ]);
    }

    /** @return array<string,mixed>|null */
    public function currentAcceptedForCompany(string $companyId): ?array
    {
        $subscription = DB::table('company_subscriptions as subscription')
            ->join('platform_plan_versions as current_plan', 'current_plan.id', '=', 'subscription.current_plan_version_id')
            ->join('platform_plans as plan', 'plan.id', '=', 'current_plan.platform_plan_id')
            ->join('company_subscription_acceptances as acceptance', static function ($join): void {
                $join->on('acceptance.company_subscription_id', '=', 'subscription.id')
                    ->on('acceptance.platform_plan_version_id', '=', 'current_plan.id');
            })
            ->where('subscription.company_id', $companyId)
            ->orderByDesc('subscription.created_at')
            ->first([
                'subscription.id as subscription_id',
                'subscription.state as subscription_state',
                'current_plan.id as plan_version_id',
                'current_plan.version as plan_version',
                'current_plan.amount_minor',
                'current_plan.currency',
                'current_plan.interval_count',
                'current_plan.interval_unit',
                'current_plan.entitlements',
                'plan.code as plan_code',
                'acceptance.accepted_at',
            ]);

        if ($subscription === null) {
            return null;
        }

        try {
            $entitlements = is_string($subscription->entitlements)
                ? json_decode($subscription->entitlements, true, 512, JSON_THROW_ON_ERROR)
                : $subscription->entitlements;
        } catch (JsonException) {
            return null;
        }
        if (! is_array($entitlements)) {
            return null;
        }

        $period = DB::table('company_subscription_periods')
            ->where('company_subscription_id', $subscription->subscription_id)
            ->where('platform_plan_version_id', $subscription->plan_version_id)
            ->whereIn('state', ['pending', 'verified'])
            ->where('starts_at', '<=', now())
            ->where('ends_at', '>', now())
            ->orderByDesc('starts_at')
            ->first(['id', 'state', 'starts_at', 'ends_at']);

        return [
            'subscription_id' => $subscription->subscription_id,
            'state' => $subscription->subscription_state,
            'accepted_plan' => [
                'id' => $subscription->plan_version_id,
                'code' => $subscription->plan_code,
                'version' => (int) $subscription->plan_version,
                'amount_minor' => (int) $subscription->amount_minor,
                'currency' => $subscription->currency,
                'interval_count' => (int) $subscription->interval_count,
                'interval_unit' => $subscription->interval_unit,
                'entitlements' => $entitlements,
                'accepted_at' => CarbonImmutable::parse($subscription->accepted_at)->toIso8601String(),
            ],
            'current_period' => $period === null ? null : [
                'id' => $period->id,
                'state' => $period->state,
                'starts_at' => CarbonImmutable::parse($period->starts_at)->toIso8601String(),
                'ends_at' => CarbonImmutable::parse($period->ends_at)->toIso8601String(),
            ],
        ];
    }
}
