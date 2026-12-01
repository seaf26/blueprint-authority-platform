<?php

namespace App\Modules\CompanySubscriptions\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CompanyInvitations;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Interim, manual subscription activation by a Platform administrator (owner decision
 * 2026-12-01; online payment via Paymob is added later). It writes the same rows a verified
 * online payment would: one subscription per company, one acceptance of the plan version,
 * and an append-only verified period that the entitlement gate already understands.
 */
final readonly class ActivateCompanySubscription
{
    public const PLAN_CODE = 'manual-platform-managed';

    private const MAX_YEARS = 5;

    public function __construct(
        private OnboardingAdministration $administration,
        private CompanyInvitations $audit,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function execute(User $user, string $companyId, CarbonImmutable $validUntil): array
    {
        $now = CarbonImmutable::now('UTC');
        $validUntil = $validUntil->utc()->setMicroseconds(0);
        if ($validUntil->lte($now) || $validUntil->gt($now->addYears(self::MAX_YEARS))) {
            return ['status' => 'invalid-period'];
        }

        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $companyId, $validUntil, $now): array {
            $actor = $this->administration->platformAdministrator($user);
            if ($actor === null) {
                return ['status' => 'denied'];
            }
            $company = DB::table('companies')->where('id', $companyId)->lockForUpdate()->first(['id', 'company_types', 'status']);
            if ($company === null || str_contains((string) $company->company_types, '"Platform"')) {
                return ['status' => 'not-found'];
            }
            if ($company->status !== 'active') {
                return ['status' => 'company-inactive'];
            }

            $subscription = DB::table('company_subscriptions')->where('company_id', $companyId)->lockForUpdate()->first();
            if ($subscription === null) {
                $planVersionId = $this->manualPlanVersionId($now);
                $subscriptionId = (string) Str::uuid();
                DB::table('company_subscriptions')->insert([
                    'id' => $subscriptionId, 'company_id' => $companyId, 'current_plan_version_id' => $planVersionId,
                    'state' => 'active', 'business_version' => 1, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
                ]);
            } else {
                $subscriptionId = (string) $subscription->id;
                $planVersionId = (string) $subscription->current_plan_version_id;
            }

            $coveredUntil = DB::table('company_subscription_periods')
                ->where('company_subscription_id', $subscriptionId)->where('platform_plan_version_id', $planVersionId)->where('state', 'verified')
                ->max('ends_at');
            if ($coveredUntil !== null) {
                $covered = CarbonImmutable::parse((string) $coveredUntil, 'UTC');
                if ($covered->equalTo($validUntil)) {
                    return ['status' => 'activated', 'data' => $this->data($companyId, $validUntil, 'unchanged')];
                }
                if ($covered->gt($validUntil)) {
                    return ['status' => 'period-already-covered'];
                }
            }

            DB::table('company_subscription_acceptances')->insertOrIgnore([
                'id' => (string) Str::uuid(), 'company_subscription_id' => $subscriptionId, 'platform_plan_version_id' => $planVersionId,
                'accepted_by_customer_account_id' => $actor->id, 'accepted_at' => $now, 'created_at' => $now, 'updated_at' => $now,
            ]);
            // Entitlement reads the period with the latest start, so a new period must start strictly after the previous one.
            $previousStart = DB::table('company_subscription_periods')->where('company_subscription_id', $subscriptionId)->max('starts_at');
            $startsAt = $previousStart !== null && CarbonImmutable::parse((string) $previousStart, 'UTC')->gte($now) ? CarbonImmutable::parse((string) $previousStart, 'UTC')->addSecond() : $now;
            $periodId = (string) Str::uuid();
            DB::table('company_subscription_periods')->insert([
                'id' => $periodId, 'company_subscription_id' => $subscriptionId, 'platform_plan_version_id' => $planVersionId,
                'checkout_request_id' => null, 'starts_at' => $startsAt, 'ends_at' => $validUntil, 'state' => 'verified',
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            DB::table('company_subscriptions')->where('id', $subscriptionId)->update([
                'state' => 'active', 'business_version' => DB::raw('business_version + 1'), 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now,
            ]);
            DB::table('platform_subscription_ledger_entries')->insert([
                'id' => (string) Str::uuid(), 'company_id' => $companyId, 'company_subscription_id' => $subscriptionId,
                'subscription_period_id' => $periodId, 'amount_minor' => 0, 'currency' => 'EGP', 'state' => 'verified',
                'idempotency_key' => 'manual-activation:'.$periodId, 'provider_key' => 'manual', 'provider_reference' => $periodId,
                'occurred_at' => $now, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->audit->audit('subscription.activated', $actor->id, $companyId, null, [
                'valid_until' => $validUntil->toAtomString(), 'period_id' => $periodId,
            ]);

            return ['status' => 'activated', 'data' => $this->data($companyId, $validUntil, 'activated')];
        });

        return $result;
    }

    private function manualPlanVersionId(CarbonImmutable $now): string
    {
        DB::table('platform_plans')->insertOrIgnore(['id' => (string) Str::uuid(), 'code' => self::PLAN_CODE, 'created_at' => $now, 'updated_at' => $now]);
        $planId = (string) DB::table('platform_plans')->where('code', self::PLAN_CODE)->value('id');
        DB::table('platform_plan_versions')->insertOrIgnore([
            'id' => (string) Str::uuid(), 'platform_plan_id' => $planId, 'version' => 1, 'amount_minor' => 0, 'currency' => 'EGP',
            'interval_count' => 1, 'interval_unit' => 'month', 'entitlements' => json_encode([], JSON_THROW_ON_ERROR),
            'created_at' => $now, 'updated_at' => $now,
        ]);

        return (string) DB::table('platform_plan_versions')->where('platform_plan_id', $planId)->where('version', 1)->value('id');
    }

    /** @return array<string,mixed> */
    private function data(string $companyId, CarbonImmutable $validUntil, string $outcome): array
    {
        return ['company_id' => $companyId, 'subscription_state' => 'active', 'valid_until' => $validUntil->toAtomString(), 'outcome' => $outcome];
    }
}
