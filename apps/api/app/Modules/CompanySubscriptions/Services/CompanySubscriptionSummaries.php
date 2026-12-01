<?php

namespace App\Modules\CompanySubscriptions\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Read-only subscription standing per company, for the Platform administrator's company list. */
final readonly class CompanySubscriptionSummaries
{
    /** @return array<string,array{status:string,valid_until:?string}> keyed by company id */
    public function forAllCompanies(): array
    {
        $rows = DB::table('company_subscriptions as subscription')
            ->leftJoin('company_subscription_periods as period', static function ($join): void {
                $join->on('period.company_subscription_id', '=', 'subscription.id')->where('period.state', '=', 'verified');
            })
            ->groupBy('subscription.company_id', 'subscription.state')
            ->get(['subscription.company_id', 'subscription.state', DB::raw('MAX(period.ends_at) as ends_at')]);

        $now = CarbonImmutable::now('UTC');
        $summaries = [];
        foreach ($rows as $row) {
            $until = $row->ends_at === null ? null : CarbonImmutable::parse((string) $row->ends_at, 'UTC');
            $summaries[(string) $row->company_id] = [
                'status' => $until === null ? (string) $row->state : ($until->gt($now) ? 'active' : 'expired'),
                'valid_until' => $until?->toAtomString(),
            ];
        }

        return $summaries;
    }
}
