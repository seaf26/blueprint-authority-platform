<?php

namespace App\Modules\CompanySubscriptions\Repositories\Contracts;

use Closure;
use DateTimeInterface;
use stdClass;

interface CompanySubscriptionProviderCallbackRepository
{
    /**
     * @template TCallbackReturnType
     *
     * @param  Closure(): TCallbackReturnType  $operation
     * @return TCallbackReturnType
     */
    public function transaction(Closure $operation): mixed;

    public function hasExactCallback(string $providerKey, string $transactionReference, string $payloadDigest): bool;

    public function checkoutForOrder(string $providerKey, string $orderReference): ?stdClass;

    public function subscriptionForCheckout(string $subscriptionId, string $companyId): ?stdClass;

    public function hasAcceptedPlan(string $subscriptionId, string $planVersionId): bool;

    /** @param array<string, mixed> $callback */
    public function appendCallback(array $callback): void;

    public function planVersion(string $planVersionId): ?stdClass;

    public function periodForCheckout(string $checkoutId): ?stdClass;

    public function latestVerifiedPeriodEnd(string $subscriptionId): ?string;

    /** @param array<string, mixed> $period */
    public function appendPeriod(array $period): void;

    /** @param array<string, mixed> $entry */
    public function appendLedgerEntry(array $entry): void;

    public function activateSubscription(string $subscriptionId, DateTimeInterface $at): void;
}
