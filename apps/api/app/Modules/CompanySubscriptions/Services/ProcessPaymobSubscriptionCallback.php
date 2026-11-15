<?php

namespace App\Modules\CompanySubscriptions\Services;

use App\Modules\CompanySubscriptions\Repositories\Contracts\CompanySubscriptionProviderCallbackRepository;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ProcessPaymobSubscriptionCallback
{
    public function __construct(
        private PaymobTransactionHmacVerifier $verifier,
        private CompanySubscriptionProviderCallbackRepository $callbacks,
        private CompanySubscriptionReadProjectionCache $readProjections,
    ) {}

    /**
     * @param  array<string, mixed>  $payload
     * @return array{status: 'invalid-signature'|'invalid-payload'|'duplicate'|'activated'|'unmatched'|'not-activated'}
     */
    public function execute(array $payload): array
    {
        if (($payload['type'] ?? null) !== 'TRANSACTION' || ! $this->verifier->verify($payload)) {
            return ['status' => 'invalid-signature'];
        }
        $transaction = $payload['obj'] ?? null;
        if (! is_array($transaction) || ! isset($transaction['id'], $transaction['order']['id'])) {
            return ['status' => 'invalid-payload'];
        }
        $transactionId = (string) $transaction['id'];
        $orderReference = (string) $transaction['order']['id'];
        $occurredAt = CarbonImmutable::now('UTC');
        $payloadDigest = hash('sha256', strtolower((string) $payload['hmac']));

        $activatedCompanyId = null;
        try {
            $result = $this->callbacks->transaction(function () use ($transaction, $transactionId, $orderReference, $occurredAt, $payloadDigest, &$activatedCompanyId): array {
                if ($this->callbacks->hasExactCallback('paymob', $transactionId, $payloadDigest)) {
                    return ['status' => 'duplicate'];
                }

                $checkout = $this->callbacks->checkoutForOrder('paymob', $orderReference);
                $kind = $this->eventKind($transaction);
                $subscription = $checkout === null ? null : $this->callbacks->subscriptionForCheckout($checkout->company_subscription_id, $checkout->company_id);
                $accepted = $checkout !== null && $this->callbacks->hasAcceptedPlan($checkout->company_subscription_id, $checkout->platform_plan_version_id);
                $matched = $checkout !== null
                    && $subscription !== null
                    && $subscription->current_plan_version_id === $checkout->platform_plan_version_id
                    && $accepted
                    && (int) ($transaction['amount_cents'] ?? -1) === (int) $checkout->amount_minor
                    && strtoupper((string) ($transaction['currency'] ?? '')) === strtoupper($checkout->currency);
                $recordedKind = $matched ? $kind : 'unmatched';
                $checkoutId = $matched ? $checkout->id : null;

                $this->callbacks->appendCallback([
                    'id' => (string) Str::uuid(),
                    'checkout_request_id' => $checkoutId,
                    'provider_key' => 'paymob',
                    'provider_transaction_reference' => $transactionId,
                    'provider_order_reference' => $orderReference,
                    'event_kind' => $recordedKind,
                    'amount_minor' => (int) $transaction['amount_cents'],
                    'currency' => strtoupper((string) $transaction['currency']),
                    'event_success' => (bool) $transaction['success'],
                    'event_pending' => (bool) $transaction['pending'],
                    'event_refunded' => (bool) $transaction['is_refunded'],
                    'event_voided' => (bool) $transaction['is_voided'],
                    'payload_sha256' => $payloadDigest,
                    'received_at' => $occurredAt,
                    'created_at' => $occurredAt,
                    'updated_at' => $occurredAt,
                ]);

                if (! $matched) {
                    return ['status' => 'unmatched'];
                }
                if ($kind !== 'success') {
                    return ['status' => 'not-activated'];
                }

                $plan = $this->callbacks->planVersion($checkout->platform_plan_version_id);
                if ($plan === null) {
                    return ['status' => 'unmatched'];
                }
                if ($this->callbacks->periodForCheckout($checkout->id) !== null) {
                    return ['status' => 'duplicate'];
                }

                $previousEnd = $this->callbacks->latestVerifiedPeriodEnd($subscription->id);
                $startsAt = $previousEnd === null ? $occurredAt : CarbonImmutable::parse($previousEnd, 'UTC')->utc();
                $endsAt = $this->periodEnd($startsAt, (int) $plan->interval_count, (string) $plan->interval_unit);
                if ($endsAt === null) {
                    return ['status' => 'unmatched'];
                }
                $periodId = (string) Str::uuid();
                $this->callbacks->appendPeriod([
                    'id' => $periodId,
                    'company_subscription_id' => $subscription->id,
                    'platform_plan_version_id' => $checkout->platform_plan_version_id,
                    'checkout_request_id' => $checkout->id,
                    'starts_at' => $startsAt,
                    'ends_at' => $endsAt,
                    'state' => 'verified',
                    'record_version' => 1,
                    'created_at' => $occurredAt,
                    'updated_at' => $occurredAt,
                ]);
                $this->callbacks->appendLedgerEntry([
                    'id' => (string) Str::uuid(),
                    'company_id' => $checkout->company_id,
                    'company_subscription_id' => $subscription->id,
                    'subscription_period_id' => $periodId,
                    'amount_minor' => $checkout->amount_minor,
                    'currency' => $checkout->currency,
                    'state' => 'verified',
                    'idempotency_key' => 'subscription-checkout:'.$checkout->id,
                    'provider_key' => 'paymob',
                    'provider_reference' => $transactionId,
                    'occurred_at' => $occurredAt,
                    'created_at' => $occurredAt,
                    'updated_at' => $occurredAt,
                ]);
                $this->callbacks->activateSubscription($subscription->id, $occurredAt);
                $activatedCompanyId = $checkout->company_id;

                return ['status' => 'activated'];
            });
        } catch (QueryException $exception) {
            if (str_contains($exception->getMessage(), 'subscription_callback_exact_retry_unique')) {
                return ['status' => 'duplicate'];
            }
            throw $exception;
        }

        if ($result['status'] === 'activated' && $activatedCompanyId !== null) {
            DB::afterCommit(fn () => $this->readProjections->invalidateCompany((string) $activatedCompanyId));
        }

        return $result;
    }

    /** @param array<string, mixed> $transaction */
    private function eventKind(array $transaction): string
    {
        if (($transaction['is_refunded'] ?? false) === true || ($transaction['is_refund'] ?? false) === true) {
            return 'refunded';
        }
        if (($transaction['is_voided'] ?? false) === true || ($transaction['is_void'] ?? false) === true) {
            return 'voided';
        }

        return ($transaction['success'] ?? false) === true && ($transaction['pending'] ?? true) === false
            ? 'success'
            : 'failure';
    }

    private function periodEnd(CarbonImmutable $startsAt, int $count, string $unit): ?CarbonImmutable
    {
        if ($count < 1 || ! in_array($unit, ['day', 'week', 'month', 'year'], true)) {
            return null;
        }
        $method = match ($unit) {
            'day' => 'addDays',
            'week' => 'addWeeks',
            'month' => 'addMonthsNoOverflow',
            'year' => 'addYearsNoOverflow',
        };

        return $startsAt->utc()->{$method}($count);
    }
}
